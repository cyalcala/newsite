'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  isPublicEligible,
  isDefaultCatalogVisible
} = require('../../river/shared/eligibility.cjs');
const { buildM2 } = require('./m2.cjs');

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const DEFAULT_JOURNEYS = Object.freeze([
  {
    id: 'learn',
    slug: 'learn',
    title: 'Learn',
    subtitle: 'Foundations, open university courses, and certifications',
    description: 'Start with clear fundamentals, university curricula, and free AI literacy pathways.',
    icon: '/freebies/assets/journey-learn.svg',
    href: '/freebies/learn/',
    accent: 'ocean'
  },
  {
    id: 'create',
    slug: 'create',
    title: 'Create',
    subtitle: 'AI film, design, writing, prompts, and creative workflows',
    description: 'Produce storyboards, visuals, audio cleanup, and writing drafts without paid lock-in.',
    icon: '/freebies/assets/journey-create.svg',
    href: '/freebies/create/',
    accent: 'lavender'
  },
  {
    id: 'build',
    slug: 'build',
    title: 'Build',
    subtitle: 'Open-source repos, agents, MCP, local models, and automation',
    description: 'Inspect source code, licenses, and hardware needs before adopting developer tools.',
    icon: '/freebies/assets/journey-build.svg',
    href: '/freebies/build/',
    accent: 'turquoise'
  },
  {
    id: 'earn',
    slug: 'earn',
    title: 'Earn',
    subtitle: 'VA skills, freelancing readiness, client workflows, and remote work',
    description: 'Build practical digital skills, assemble portfolio proof, and connect to VA Freelance Hub.',
    icon: '/freebies/assets/journey-earn.svg',
    href: '/freebies/earn/',
    accent: 'free'
  },
  {
    id: 'connect',
    slug: 'connect',
    title: 'Connect',
    subtitle: 'Genuinely free communities, public webinars, and peer learning',
    description: 'Find open communities and public learning events with upfront account and access terms.',
    icon: '/freebies/assets/journey-connect.svg',
    href: '/freebies/connect/',
    accent: 'ocean'
  }
]);

const DEFAULT_SYNONYMS = Object.freeze({
  'remove background noise': ['audio', 'noise', 'denoise', 'voice', 'podcast', 'clean', 'speech'],
  'make product videos': ['video', 'filmmaking', 'storyboard', 'shot', 'product', 'reel', 'ad'],
  'ai video on my phone': ['video', 'mobile', 'phone', 'browser', 'web', 'storyboard'],
  'no gpu': ['cpu', 'web', 'browser', 'hosted', 'lightweight', 'phone', 'no-gpu'],
  'free alternatives to paid tools': ['open', 'mit', 'apache', 'oss', 'alternative', 'self-hosted', 'free'],
  va: ['virtual', 'assistant', 'freelance', 'filipino', 'admin', 'client', 'remote'],
  filipino: ['philippines', 'va', 'freelance', 'tesda', 'remote', 'starter'],
  agents: ['agent', 'mcp', 'automation', 'workflow', 'orchestration', 'tool'],
  mcp: ['model context protocol', 'agent', 'connector', 'server', 'tools'],
  local: ['offline', 'self-hosted', 'ollama', 'gguf', 'cli', 'privacy'],
  'open source': ['osi', 'mit', 'apache', 'gpl', 'repo', 'github', 'open-source']
});

const ACCESS_LABELS = Object.freeze({
  osi_open_source: 'Open Source (OSI)',
  source_available: 'Source Available',
  free_hosted_no_expiry: 'Free Hosted (No Expiry)',
  free_tier_limited: 'Free Tier (Limited)',
  free_credits_expiring: 'Free Credits (Expiring)',
  free_trial: 'Free Trial (Opt-in)',
  self_hosted_compute_cost: 'Free Software (Own Compute)',
  personal_noncommercial: 'Free Personal / Non-Commercial',
  genuinely_free_membership: 'Free Public Community',
  free_public_with_optional_paid: 'Free Public + Optional Paid',
  application_gated_free: 'Free via Application',
  freemium: 'Freemium (Core Free)',
  time_limited_event: 'Time-Limited Public Event'
});

const RESOURCE_TYPE_LABELS = Object.freeze({
  public_course: 'Public Course',
  free_guide: 'Free Guide',
  public_creator_resource: 'Creator Resource',
  free_community: 'Free Community',
  public_webinar_event: 'Webinar / Event',
  professional_pathway: 'Professional Pathway',
  free_certification_opportunity: 'Free Certification',
  repo: 'Repository',
  model: 'Model',
  tool: 'Tool',
  prompt: 'Prompt',
  workflow: 'Workflow',
  template: 'Template',
  tutorial: 'Tutorial'
});

const VERIFICATION_LABELS = Object.freeze({
  discovered: 'Discovered',
  source_verified: 'Source verified',
  editorially_curated: 'Editorially curated',
  hands_on_tested: 'Hands-on tested'
});

function readJsonIfExists(filePath, fallback = null) {
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readJsonDirectory(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return [];
  const files = fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.json'))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
  return files.map((file) => JSON.parse(fs.readFileSync(path.join(dirPath, file), 'utf8')));
}

function isSafeSynonymKey(key) {
  return typeof key === 'string' && key.length > 0 && !UNSAFE_KEYS.has(key);
}

function addSynonymAliases(target, rawKey, rawAliases) {
  const key = typeof rawKey === 'string' ? rawKey.trim().toLowerCase() : '';
  if (!isSafeSynonymKey(key) || !Array.isArray(rawAliases)) return;
  const cleaned = rawAliases
    .filter((a) => typeof a === 'string')
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);
  if (cleaned.length === 0) return;
  const existing = Object.hasOwn(target, key) ? target[key] : [];
  target[key] = Array.from(new Set([...existing, ...cleaned]));
}

function mergeSynonyms(rawCustom) {
  const merged = Object.create(null);
  for (const [k, v] of Object.entries(DEFAULT_SYNONYMS)) {
    addSynonymAliases(merged, k, v);
  }
  if (!rawCustom || typeof rawCustom !== 'object' || Array.isArray(rawCustom)) {
    return Object.assign({}, merged);
  }

  if (Array.isArray(rawCustom.outcome_intents)) {
    for (const intent of rawCustom.outcome_intents) {
      if (!intent || typeof intent !== 'object' || Array.isArray(intent)) continue;
      if (typeof intent.phrase !== 'string') continue;
      const combined = [
        ...(Array.isArray(intent.aliases) ? intent.aliases : []),
        ...(Array.isArray(intent.target_tags) ? intent.target_tags : [])
      ];
      addSynonymAliases(merged, intent.phrase, combined);
    }
  }

  if (Array.isArray(rawCustom.synonyms)) {
    for (const item of rawCustom.synonyms) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rawKey = typeof item.term === 'string'
        ? item.term
        : (typeof item.phrase === 'string' ? item.phrase : item.query);
      const aliases = Array.isArray(item.aliases)
        ? item.aliases
        : (Array.isArray(item.expansions) ? item.expansions : []);
      addSynonymAliases(merged, rawKey, aliases);
    }
  } else if (rawCustom.synonyms && typeof rawCustom.synonyms === 'object') {
    for (const [k, v] of Object.entries(rawCustom.synonyms)) {
      addSynonymAliases(merged, k, v);
    }
  }

  if (Array.isArray(rawCustom.entries)) {
    for (const item of rawCustom.entries) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rawKey = typeof item.term === 'string'
        ? item.term
        : (typeof item.phrase === 'string' ? item.phrase : item.query);
      const aliases = Array.isArray(item.aliases)
        ? item.aliases
        : (Array.isArray(item.expansions) ? item.expansions : []);
      addSynonymAliases(merged, rawKey, aliases);
    }
  }

  if (rawCustom.map && typeof rawCustom.map === 'object' && !Array.isArray(rawCustom.map)) {
    for (const [k, v] of Object.entries(rawCustom.map)) {
      addSynonymAliases(merged, k, v);
    }
  }

  for (const [k, v] of Object.entries(rawCustom)) {
    if (
      k === 'schema_version' ||
      k === 'updated_at' ||
      k === 'outcome_intents' ||
      k === 'synonyms' ||
      k === 'entries' ||
      k === 'map'
    ) {
      continue;
    }
    addSynonymAliases(merged, k, v);
  }

  const plain = {};
  for (const key of Object.keys(merged)) {
    if (!isSafeSynonymKey(key)) continue;
    Object.defineProperty(plain, key, {
      value: merged[key],
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
  return plain;
}

function mergeJourneys(rawJourneys) {
  if (!rawJourneys) return DEFAULT_JOURNEYS.map((j) => ({ ...j }));
  const customList = Array.isArray(rawJourneys)
    ? rawJourneys
    : (Array.isArray(rawJourneys.journeys) ? rawJourneys.journeys : []);
  const byId = new Map(customList.map((j) => [j.id || j.slug, j]));
  return DEFAULT_JOURNEYS.map((base) => {
    const extra = byId.get(base.id);
    if (!extra || typeof extra !== 'object') return { ...base };
    return {
      ...base,
      title: extra.title || base.title,
      subtitle: extra.subtitle || base.subtitle,
      description: extra.description || base.description
    };
  });
}

function buildCatalogIndexEntry(resource, defaultVisible, effort = []) {
  const req = resource.requirements || {};
  const acc = resource.access || {};
  const lic = resource.license || {};
  const ver = resource.verification || {};
  const metrics = resource.metrics || null;
  const searchTokens = [
    resource.title,
    resource.summary,
    resource.contributor && resource.contributor.name,
    resource.resource_type,
    ...(resource.journeys || []),
    ...(resource.categories || []),
    ...(resource.tags || []),
    ...(resource.use_cases || []),
    ...(resource.audience || []),
    lic.spdx || '',
    acc.class || ''
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return {
    stable_id: resource.stable_id,
    slug: resource.slug,
    title: resource.title,
    summary: resource.summary,
    canonical_url: resource.canonical_url,
    contributor: {
      name: resource.contributor.name,
      url: resource.contributor.url
    },
    resource_type: resource.resource_type,
    journeys: resource.journeys || [],
    categories: resource.categories || [],
    tags: resource.tags || [],
    use_cases: resource.use_cases || [],
    skill_level: resource.skill_level || null,
    audience: resource.audience || [],
    access_class: acc.class,
    access_limits: acc.limits || null,
    registration_required: acc.registration_required ?? null,
    account_required: acc.account_required ?? null,
    cost_notes: acc.cost_notes || null,
    region: acc.region || null,
    free_portion: acc.free_portion || null,
    upsell: acc.upsell || null,
    license_spdx: lic.spdx || null,
    commercial_use: lic.commercial_use || 'unknown',
    os: Array.isArray(req.os) ? req.os : [],
    hardware: req.hardware || null,
    gpu_required: req.gpu_required ?? null,
    phone_friendly: req.phone_friendly ?? null,
    setup: req.setup || null,
    verification_level: ver.level,
    last_verified_at: ver.last_verified_at,
    first_published_at: resource.first_published_at,
    updated_at: resource.updated_at,
    github_stars: metrics && metrics.github_stars != null ? metrics.github_stars : null,
    momentum_score: metrics && metrics.momentum_score != null ? metrics.momentum_score : null,
    rank_score: resource.rank && typeof resource.rank.score === 'number' ? resource.rank.score : 0,
    effort: Array.isArray(effort) ? effort : [],
    default_visible: Boolean(defaultVisible),
    search_text: searchTokens
  };
}

function loadFreebiesData(options = {}) {
  const rootDir = options.rootDir || path.resolve(__dirname, '..', '..');
  const snapshotPath = options.snapshotPath || path.join(rootDir, 'data', 'freebies', 'catalog.snapshot.json');
  const versionPath = options.versionPath || path.join(rootDir, 'data', 'freebies', 'version.json');
  const contentDir = options.contentDir || path.join(rootDir, 'content', 'freebies');

  const snapshot = readJsonIfExists(snapshotPath, {
    schema_version: '1.0.0',
    catalog_version: 0,
    generated_at: new Date().toISOString(),
    last_success_at: null,
    last_attempt_at: null,
    pipeline_status: 'ok',
    counts: {
      active: 0,
      fetched: null,
      observed: null,
      qualified: null,
      held: null,
      quarantined: null,
      withdrawn: 0,
      expired: 0,
      first_published: null,
      updated: null,
      replayed: null
    },
    resources: [],
    unavailable: [],
    changes: []
  });

  const versionDoc = readJsonIfExists(versionPath, null) || {
    catalog_version: snapshot.catalog_version ?? 0,
    generated_at: snapshot.generated_at,
    last_success_at: snapshot.last_success_at ?? null,
    pipeline_status: snapshot.pipeline_status || 'ok'
  };

  const evalNow = options.now || snapshot.generated_at || new Date();

  const rawResources = Array.isArray(snapshot.resources) ? snapshot.resources : [];
  const activeResources = [];
  const eligibleById = new Map();
  const eligibleBySlug = new Map();

  for (const res of rawResources) {
    if (!res || typeof res !== 'object' || typeof res.slug !== 'string' || !SLUG_RE.test(res.slug)) continue;
    if (!isPublicEligible(res, evalNow)) continue;
    if (eligibleById.has(res.stable_id) || eligibleBySlug.has(res.slug)) continue;
    activeResources.push(res);
    eligibleById.set(res.stable_id, res);
    eligibleBySlug.set(res.slug, res);
  }

  const defaultVisibleResources = activeResources.filter((r) => isDefaultCatalogVisible(r, evalNow));

  const rawUnavailable = Array.isArray(snapshot.unavailable) ? snapshot.unavailable : [];
  const unavailable = [];
  const unavailableBySlug = new Map();
  const unavailableById = new Map();

  for (const item of rawUnavailable) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.slug !== 'string' ||
      !SLUG_RE.test(item.slug) ||
      typeof item.stable_id !== 'string' ||
      !item.stable_id
    ) {
      continue;
    }
    if (eligibleById.has(item.stable_id) || eligibleBySlug.has(item.slug)) continue;
    if (unavailableById.has(item.stable_id) || unavailableBySlug.has(item.slug)) continue;
    unavailable.push(item);
    unavailableBySlug.set(item.slug, item);
    unavailableById.set(item.stable_id, item);
  }

  const rawChanges = Array.isArray(snapshot.changes) ? snapshot.changes : [];
  const changes = [];
  for (const ch of rawChanges) {
    if (!ch || typeof ch !== 'object') continue;
    const activeRes = eligibleById.get(ch.stable_id) || null;
    const unavailItem = unavailableById.get(ch.stable_id) || null;
    if (activeRes && (ch.action === 'published' || ch.action === 'updated')) {
      const isTrial = activeRes.access && activeRes.access.class === 'free_trial';
      changes.push({
        ...ch,
        eligible: !isTrial,
        default_visible: !isTrial,
        resource: activeRes,
        title: activeRes.title,
        summary: activeRes.summary,
        slug: activeRes.slug,
        href: `/freebies/r/${activeRes.slug}/`
      });
    } else if (unavailItem && (ch.action === 'withdrawn' || ch.action === 'expired')) {
      changes.push({
        ...ch,
        eligible: false,
        default_visible: false,
        unavailable: unavailItem,
        title: unavailItem.title,
        summary: `Resource ${ch.action}.`,
        slug: unavailItem.slug,
        href: `/freebies/r/${unavailItem.slug}/`
      });
    }
  }
  // NaN-safe and consistent; ties keep snapshot order (Array.prototype.sort is stable).
  const changeTime = (c) => {
    const ms = Date.parse(c.at);
    return Number.isFinite(ms) ? ms : -Infinity;
  };
  changes.sort((a, b) => {
    const ta = changeTime(a);
    const tb = changeTime(b);
    return ta === tb ? 0 : ta > tb ? -1 : 1;
  });

  const todaysFlowItems = changes.filter((c) => c.eligible && c.default_visible).slice(0, 3);
  const rssItems = changes.filter((c) => c.eligible && c.default_visible);

  const kits = readJsonDirectory(path.join(contentDir, 'kits')).filter(
    (k) => k && typeof k === 'object' && typeof k.slug === 'string' && SLUG_RE.test(k.slug)
  );
  const tracks = readJsonDirectory(path.join(contentDir, 'tracks')).filter(
    (t) => t && typeof t === 'object' && typeof t.slug === 'string' && SLUG_RE.test(t.slug)
  );
  const kitsBySlug = new Map(kits.map((k) => [k.slug, k]));
  const tracksBySlug = new Map(tracks.map((t) => [t.slug, t]));

  const journeys = mergeJourneys(readJsonIfExists(path.join(contentDir, 'journeys.json'), null));
  const synonyms = mergeSynonyms(readJsonIfExists(path.join(contentDir, 'synonyms.json'), null));

  const m2 = buildM2(contentDir, defaultVisibleResources, eligibleBySlug);
  const catalogIndex = activeResources.map((r) =>
    buildCatalogIndexEntry(r, isDefaultCatalogVisible(r, evalNow), m2.effort.perResource.get(r.stable_id) || [])
  );

  const offersDoc = readJsonIfExists(path.join(contentDir, 'offers.json'), { offers: [] });
  const offersList = Array.isArray(offersDoc && offersDoc.offers) ? offersDoc.offers : [];
  const offersById = new Map(offersList.map((o) => [o.stable_id, o]));

  const dossiersDoc = readJsonIfExists(path.join(contentDir, 'dossiers.json'), { dossiers: [] });
  const dossiersList = Array.isArray(dossiersDoc && dossiersDoc.dossiers) ? dossiersDoc.dossiers : [];
  const dossiersBySlug = new Map(dossiersList.map((d) => [d.slug, d]));

  const pathsDoc = readJsonIfExists(path.join(contentDir, 'paths.json'), { paths: [] });
  const pathsList = Array.isArray(pathsDoc && pathsDoc.paths) ? pathsDoc.paths : [];

  const changeEventsDoc = readJsonIfExists(path.join(contentDir, 'change-events.json'), {
    schema_version: '1.0.0',
    updated_at: snapshot.generated_at,
    last_check_scope: null,
    events: []
  });

  const { buildDependencyMap } = require('./dependency-map.cjs');
  const dependencyMap = buildDependencyMap({
    activeResources,
    kits,
    tracks,
    alternatives: Array.isArray(m2?.alternatives?.entries) ? m2.alternatives.entries : [],
    dossiers: dossiersList,
    paths: pathsList,
    offers: offersList
  });

  const facets = {
    types: Array.from(new Set(activeResources.map((r) => r.resource_type))).sort(),
    accessClasses: Array.from(new Set(activeResources.map((r) => r.access.class))).sort(),
    journeys: Array.from(new Set(activeResources.flatMap((r) => r.journeys || []))).sort(),
    levels: Array.from(new Set(activeResources.map((r) => r.skill_level).filter(Boolean))).sort(),
    hasPhoneFriendly: activeResources.some((r) => r.requirements && r.requirements.phone_friendly === true),
    hasNoGpu: activeResources.some((r) => r.requirements && r.requirements.gpu_required === false)
  };

  return {
    rootDir,
    snapshot,
    versionDoc,
    evalNow,
    activeResources,
    defaultVisibleResources,
    eligibleById,
    eligibleBySlug,
    unavailable,
    unavailableBySlug,
    unavailableById,
    changes,
    todaysFlowItems,
    rssItems,
    kits,
    kitsBySlug,
    tracks,
    tracksBySlug,
    journeys,
    synonyms,
    catalogIndex,
    facets,
    m2,
    offersDoc,
    offersList,
    offersById,
    dossiersDoc,
    dossiersList,
    dossiersBySlug,
    pathsDoc,
    pathsList,
    changeEventsDoc,
    dependencyMap
  };
}

module.exports = {
  SLUG_RE,
  DEFAULT_JOURNEYS,
  DEFAULT_SYNONYMS,
  ACCESS_LABELS,
  RESOURCE_TYPE_LABELS,
  VERIFICATION_LABELS,
  mergeSynonyms,
  loadFreebiesData,
  buildCatalogIndexEntry
};
