import { createRequire } from 'node:module';
import type { SourcePolicyEvaluation } from '../adapters/types.ts';
import type {
  AccessClass,
  CandidateState,
  CommercialUse,
  RawCandidateInput,
  Resource,
  ResourceAccess,
  ResourceLicense,
  ResourceMetrics,
  ResourceRequirements,
  VerificationLevel
} from '../shared/types.ts';
import { tryCanonicalizeUrl } from './canonicalize.ts';
import { resolveIdentity } from './identity.ts';
import { evaluateQuarantine } from './quarantine.ts';
import { computeMomentum, rankResource } from './rank.ts';
import type { RubricBreakdown } from './rank.ts';
import { sanitizePlainText, sanitizeText } from './sanitize.ts';

const require = createRequire(import.meta.url);
const eligibility = require('../shared/eligibility.cjs') as {
  VALID_ACCESS_CLASSES: readonly string[];
  VALID_VERIFICATION_LEVELS: readonly string[];
  isSafePublicHttpsUrl: (u: string) => boolean;
  isPublicEligible: (resource: unknown, now?: Date | string) => boolean;
  isDefaultCatalogVisible: (resource: unknown, now?: Date | string) => boolean;
};

const VALID_ACCESS_SET = new Set<string>(eligibility.VALID_ACCESS_CLASSES);

export interface ClassifyOptions {
  sourcePolicy?: SourcePolicyEvaluation | null;
  preserveEditorialLevel?: boolean;
  contentVersion?: number;
}

export interface ClassificationResult {
  state: Extract<CandidateState, 'qualified' | 'quarantined' | 'held' | 'rejected'>;
  reasons: string[];
  rubric: RubricBreakdown;
  resource: Resource;
  defaultVisible: boolean;
  contentVersion: number;
  policyVersion: string;
  injectionSignals: string[];
}

function toSafeSlug(input: string, stableId: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  if (base.length >= 2) return base;
  const fallback = stableId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return fallback.length >= 2 ? fallback : 'ai-resource';
}

const OSI_SPDX_ALLOWLIST = new Set([
  'MIT',
  'MIT-0',
  'APACHE-2.0',
  'BSD-2-CLAUSE',
  'BSD-3-CLAUSE',
  'BSD-3-CLAUSE-CLEAR',
  'ISC',
  'MPL-2.0',
  'GPL-2.0',
  'GPL-2.0-ONLY',
  'GPL-2.0-OR-LATER',
  'GPL-3.0',
  'GPL-3.0-ONLY',
  'GPL-3.0-OR-LATER',
  'LGPL-2.1',
  'LGPL-2.1-ONLY',
  'LGPL-2.1-OR-LATER',
  'LGPL-3.0',
  'LGPL-3.0-ONLY',
  'LGPL-3.0-OR-LATER',
  'AGPL-3.0',
  'AGPL-3.0-ONLY',
  'AGPL-3.0-OR-LATER',
  'UNLICENSE',
  '0BSD',
  'ZLIB',
  'POSTGRESQL',
  'CC0-1.0',
  'EPL-2.0',
  'EPL-1.0',
  'ARTISTIC-2.0',
  'BSL-1.0',
  'NCSA',
  'PYTHON-2.0',
  'EUPL-1.2'
]);

const SOURCE_AVAILABLE_SPDX = new Set([
  'BSL-1.1',
  'BUSL-1.1',
  'SSPL-1.0',
  'ELASTIC-2.0',
  'FSL-1.0-MIT',
  'FSL-1.1-MIT',
  'FSL-1.1-APACHE-2.0',
  'POLYFORM-SMALL-BUSINESS-1.0.0'
]);

function inferCommercialUse(
  explicit: CommercialUse | undefined,
  spdx: string | null,
  accessClass: AccessClass
): CommercialUse {
  if (
    explicit === 'allowed' ||
    explicit === 'restricted' ||
    explicit === 'noncommercial_only' ||
    explicit === 'unknown'
  ) {
    return explicit;
  }
  if (accessClass === 'personal_noncommercial') return 'noncommercial_only';
  if (accessClass === 'source_available') return 'restricted';
  if (!spdx) return 'unknown';
  const upper = spdx.trim().toUpperCase();
  if (OSI_SPDX_ALLOWLIST.has(upper)) return 'allowed';
  if (/(?:^|-)NC(?:$|-)|NONCOMMERCIAL/i.test(upper)) return 'noncommercial_only';
  if (SOURCE_AVAILABLE_SPDX.has(upper)) return 'restricted';
  return 'unknown';
}

export function scoreQualityRubric(
  candidate: RawCandidateInput,
  now: Date | string = new Date()
): RubricBreakdown {
  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime();

  // 1. Usefulness (0..25)
  let usefulness = 8;
  if ((candidate.use_cases?.length ?? 0) > 0) usefulness += 6;
  if ((candidate.journeys?.length ?? 0) > 0) usefulness += 5;
  if ((candidate.summary?.trim().length ?? 0) >= 40) usefulness += 6;
  usefulness = Math.min(25, usefulness);

  // 2. Source credibility (0..15)
  let credibility = 6;
  if (candidate.contributor?.name && eligibility.isSafePublicHttpsUrl(candidate.contributor.url)) {
    credibility += 5;
  }
  const stars =
    typeof candidate.metrics?.github_stars === 'number' &&
    Number.isFinite(candidate.metrics.github_stars)
      ? candidate.metrics.github_stars
      : 0;
  if (stars >= 50 || candidate.verification?.level === 'editorially_curated') {
    credibility += 4;
  }
  credibility = Math.min(15, credibility);

  // 3. Documentation quality (0..15)
  let documentation = 4;
  const doc = candidate.documentation_signals;
  if (doc?.has_readme) documentation += 3;
  if (doc?.has_quickstart) documentation += 4;
  if (doc?.has_examples) documentation += 2;
  if (doc?.has_limits_documented || candidate.access?.limits) documentation += 2;
  documentation = Math.min(15, documentation);

  // 4. Genuine free access (0..15)
  const ac = candidate.access?.class ?? 'unknown';
  let genuineFree = 0;
  if (ac === 'osi_open_source' || ac === 'free_hosted_no_expiry') genuineFree = 15;
  else if (ac === 'free_tier_limited' || ac === 'self_hosted_compute_cost' || ac === 'genuinely_free_membership') {
    genuineFree = 12;
  } else if (ac === 'free_public_with_optional_paid' || ac === 'source_available' || ac === 'personal_noncommercial') {
    genuineFree = 10;
  } else if (ac === 'freemium' || ac === 'free_credits_expiring' || ac === 'time_limited_event' || ac === 'application_gated_free') {
    genuineFree = 8;
  } else if (ac === 'free_trial') {
    genuineFree = 4;
  } else {
    genuineFree = 0;
  }

  // 5. Maintenance evidence (0..10)
  let maintenance = 0;
  const maintenanceTimestamp = candidate.metrics?.last_push_at ?? candidate.upstream_updated_at ?? null;
  if (candidate.metrics?.archived === true) {
    maintenance = 0;
  } else if (maintenanceTimestamp) {
    const ts = Date.parse(maintenanceTimestamp);
    if (
      Number.isFinite(ts) &&
      Number.isFinite(nowMs) &&
      ts <= nowMs + 86_400_000
    ) {
      const ageDays = Math.max(0, (nowMs - ts) / 86_400_000);
      if (ageDays <= 30) maintenance = 10;
      else if (ageDays <= 90) maintenance = 8;
      else if (ageDays <= 180) maintenance = 5;
      else maintenance = 2;
    } else {
      maintenance = 2;
    }
  } else {
    maintenance = 2;
  }

  // 6. Ease of adoption (0..10)
  let easeOfAdoption = 4;
  if (candidate.requirements?.phone_friendly === true || candidate.adoption_signals?.phone_friendly === true) {
    easeOfAdoption += 3;
  }
  if (candidate.requirements?.gpu_required === false || candidate.adoption_signals?.gpu_required === false) {
    easeOfAdoption += 3;
  }
  easeOfAdoption = Math.min(10, easeOfAdoption);

  // 7. License clarity (0..5)
  let licenseClarity = 0;
  if (candidate.license?.evidence_url && eligibility.isSafePublicHttpsUrl(candidate.license.evidence_url)) {
    licenseClarity += 2;
  }
  if (candidate.license?.spdx || candidate.license?.code || candidate.license?.content) {
    licenseClarity += 2;
  }
  if (candidate.license?.commercial_use && candidate.license.commercial_use !== 'unknown') {
    licenseClarity += 1;
  }
  licenseClarity = Math.min(5, licenseClarity);

  // 8. Distinctiveness (0..5)
  const rawDistinctiveness =
    typeof candidate.distinctiveness_score === 'number' &&
    Number.isFinite(candidate.distinctiveness_score)
      ? candidate.distinctiveness_score
      : 3;
  const distinctiveness = Math.min(5, Math.max(1, rawDistinctiveness));

  const total =
    usefulness +
    credibility +
    documentation +
    genuineFree +
    maintenance +
    easeOfAdoption +
    licenseClarity +
    distinctiveness;

  return {
    usefulness,
    credibility,
    documentation,
    genuine_free_access: genuineFree,
    maintenance,
    ease_of_adoption: easeOfAdoption,
    license_clarity: licenseClarity,
    distinctiveness,
    total
  };
}

export function classifyCandidate(
  rawCandidate: RawCandidateInput,
  policyVersion: string,
  now: Date | string = new Date(),
  options: ClassifyOptions = {}
): ClassificationResult {
  const nowIso = typeof now === 'string' ? now : now.toISOString();
  const injectionSignals: string[] = [];

  const titleSan = sanitizeText(rawCandidate.title, { maxChars: 160, fallback: 'Untitled Resource' });
  const summarySan = sanitizeText(rawCandidate.summary, {
    maxChars: 600,
    fallback: 'Metadata record pending editorial summary.'
  });
  injectionSignals.push(...titleSan.injectionSignals, ...summarySan.injectionSignals);

  const identity = resolveIdentity(rawCandidate);
  const canonicalUrl = identity.validUrl ? identity.canonicalUrl : rawCandidate.canonical_url;

  const contribUrlCanon = tryCanonicalizeUrl(rawCandidate.contributor?.url ?? '');
  const contributor = {
    name: sanitizePlainText(rawCandidate.contributor?.name, 120, undefined, 'Unknown Contributor'),
    url: contribUrlCanon.ok ? contribUrlCanon.url : String(rawCandidate.contributor?.url ?? '')
  };

  const rawAccessClass = rawCandidate.access?.class;
  const hasAccessEvidence = Boolean(
    rawCandidate.access?.evidence_url && eligibility.isSafePublicHttpsUrl(rawCandidate.access.evidence_url)
  );
  let accessClass: AccessClass =
    rawAccessClass && VALID_ACCESS_SET.has(rawAccessClass) ? rawAccessClass : 'unknown';

  // Missing free-access evidence forces unknown (quarantined) unless paid_only/expired
  if (!hasAccessEvidence && accessClass !== 'paid_only' && accessClass !== 'expired') {
    accessClass = 'unknown';
  }

  const accessEvidenceCanon = tryCanonicalizeUrl(rawCandidate.access?.evidence_url ?? '');
  const access: ResourceAccess = {
    class: accessClass,
    limits:
      rawCandidate.access?.limits != null
        ? sanitizePlainText(rawCandidate.access.limits, 400)
        : null,
    registration_required: rawCandidate.access?.registration_required ?? null,
    account_required: rawCandidate.access?.account_required ?? null,
    cost_notes:
      rawCandidate.access?.cost_notes != null
        ? sanitizePlainText(rawCandidate.access.cost_notes, 400)
        : null,
    region:
      rawCandidate.access?.region != null
        ? sanitizePlainText(rawCandidate.access.region, 160)
        : null,
    free_portion:
      rawCandidate.access?.free_portion != null
        ? sanitizePlainText(rawCandidate.access.free_portion, 400)
        : null,
    upsell:
      rawCandidate.access?.upsell != null
        ? sanitizePlainText(rawCandidate.access.upsell, 400)
        : null,
    evidence_url: accessEvidenceCanon.ok
      ? accessEvidenceCanon.url
      : String(rawCandidate.access?.evidence_url ?? '')
  };

  const spdx =
    rawCandidate.license?.spdx && rawCandidate.license.spdx !== 'NOASSERTION'
      ? sanitizePlainText(rawCandidate.license.spdx, 80)
      : null;
  const licenseEvidenceCanon = tryCanonicalizeUrl(rawCandidate.license?.evidence_url ?? '');
  const license: ResourceLicense = {
    spdx,
    code:
      rawCandidate.license?.code != null
        ? sanitizePlainText(rawCandidate.license.code, 400)
        : spdx,
    weights:
      rawCandidate.license?.weights != null
        ? sanitizePlainText(rawCandidate.license.weights, 400)
        : null,
    content:
      rawCandidate.license?.content != null
        ? sanitizePlainText(rawCandidate.license.content, 400)
        : null,
    commercial_use: inferCommercialUse(rawCandidate.license?.commercial_use, spdx, accessClass),
    evidence_url: licenseEvidenceCanon.ok
      ? licenseEvidenceCanon.url
      : String(rawCandidate.license?.evidence_url ?? '')
  };

  // Never auto-assign hands_on_tested unless explicitly requested for human-reviewed editorial records.
  let verificationLevel: VerificationLevel = rawCandidate.verification?.level ?? 'discovered';
  if (verificationLevel === 'hands_on_tested' && !options.preserveEditorialLevel) {
    verificationLevel = 'source_verified';
  }
  if (!eligibility.VALID_VERIFICATION_LEVELS.includes(verificationLevel)) {
    verificationLevel = 'discovered';
  }

  const evidenceUrls = (rawCandidate.verification?.evidence_urls ?? [canonicalUrl])
    .map((u) => {
      const c = tryCanonicalizeUrl(u);
      return c.ok ? c.url : u;
    })
    .filter((u) => typeof u === 'string' && u.length > 0);

  const normalizedForCheck: RawCandidateInput = {
    ...rawCandidate,
    stable_id: identity.stableId,
    title: titleSan.text,
    summary: summarySan.text,
    canonical_url: canonicalUrl,
    contributor,
    access,
    license,
    verification: {
      level: verificationLevel,
      last_verified_at: rawCandidate.verification?.last_verified_at ?? '',
      evidence_urls: evidenceUrls
    }
  };

  const quarantineEval = evaluateQuarantine(normalizedForCheck, nowIso, injectionSignals, {
    titleUsedFallback: titleSan.usedFallback
  });
  const rubric = scoreQualityRubric(normalizedForCheck, nowIso);
  const momentum = computeMomentum(
    rawCandidate.metrics,
    rawCandidate.evidence_history,
    nowIso
  );
  const rank = rankResource({
    rubric,
    verificationLevel,
    accessClass,
    upstreamUpdatedAt: rawCandidate.upstream_updated_at ?? null,
    momentum,
    now: nowIso
  });

  const requirements: ResourceRequirements = {
    os:
      Array.isArray(rawCandidate.requirements?.os) && rawCandidate.requirements.os.length > 0
        ? [...new Set(rawCandidate.requirements.os)]
        : ['cross_platform'],
    hardware:
      rawCandidate.requirements?.hardware != null
        ? sanitizePlainText(rawCandidate.requirements.hardware, 240)
        : null,
    gpu_required: rawCandidate.requirements?.gpu_required ?? null,
    phone_friendly: rawCandidate.requirements?.phone_friendly ?? null,
    setup:
      rawCandidate.requirements?.setup != null
        ? sanitizePlainText(rawCandidate.requirements.setup, 120)
        : null
  };

  const metrics: ResourceMetrics | null = rawCandidate.metrics
    ? {
        github_stars: rawCandidate.metrics.github_stars ?? null,
        forks: rawCandidate.metrics.forks ?? null,
        archived: rawCandidate.metrics.archived ?? null,
        last_push_at: rawCandidate.metrics.last_push_at ?? null,
        momentum_score: momentum.momentum_score,
        momentum_window_days: momentum.momentum_window_days
      }
    : null;

  const contentVersion = options.contentVersion ?? rawCandidate.content_version ?? 1;

  const resource: Resource = {
    stable_id: identity.stableId,
    slug: toSafeSlug(rawCandidate.slug ?? titleSan.text, identity.stableId),
    title: titleSan.text,
    summary: summarySan.text,
    canonical_url: canonicalUrl,
    source_id: rawCandidate.source_id,
    contributor,
    resource_type: rawCandidate.resource_type,
    journeys:
      Array.isArray(rawCandidate.journeys) && rawCandidate.journeys.length > 0
        ? [...new Set(rawCandidate.journeys)]
        : ['build'],
    categories:
      Array.isArray(rawCandidate.categories) && rawCandidate.categories.length > 0
        ? [...new Set(rawCandidate.categories)]
        : ['ai-tools'],
    tags: [
      ...new Set(
        (rawCandidate.tags ?? [])
          .map((t) => sanitizePlainText(t, 50))
          .filter((t) => t.length > 0)
      )
    ].slice(0, 20),
    use_cases: (rawCandidate.use_cases ?? [])
      .map((u) => sanitizePlainText(u, 160))
      .filter((u) => u.length > 0)
      .slice(0, 12),
    skill_level: rawCandidate.skill_level ?? null,
    audience:
      Array.isArray(rawCandidate.audience) && rawCandidate.audience.length > 0
        ? [...new Set(rawCandidate.audience.map((a) => sanitizePlainText(a, 60)).filter(Boolean))]
        : ['builders'],
    access,
    license,
    requirements,
    event: rawCandidate.event ?? null,
    verification: {
      level: verificationLevel,
      last_verified_at: rawCandidate.verification?.last_verified_at ?? '',
      evidence_urls: evidenceUrls
    },
    first_discovered_at: rawCandidate.first_discovered_at ?? nowIso,
    upstream_updated_at: rawCandidate.upstream_updated_at ?? null,
    first_published_at: rawCandidate.first_published_at ?? nowIso,
    updated_at: rawCandidate.updated_at ?? nowIso,
    metrics,
    rank,
    related: {
      kits: [...(rawCandidate.related?.kits ?? [])],
      tracks: [...(rawCandidate.related?.tracks ?? [])],
      lab: [...(rawCandidate.related?.lab ?? [])]
    },
    status: rawCandidate.status ?? 'active',
    suppressed: rawCandidate.suppressed ?? false,
    content_version: contentVersion,
    safety_flags: [...(rawCandidate.safety_flags ?? [])]
  };

  const reasons: string[] = [];
  if (injectionSignals.length > 0) {
    reasons.push(`sanitized_injection_signals:${injectionSignals.join(',')}`);
  }
  if (accessClass === 'free_trial') {
    reasons.push('free_trial_opt_in_only');
  }

  let state: ClassificationResult['state'];
  if (quarantineEval.action === 'reject') {
    state = 'rejected';
    reasons.push(...quarantineEval.triggers);
  } else if (quarantineEval.action === 'quarantine') {
    state = 'quarantined';
    reasons.push(...quarantineEval.triggers);
  } else if (options.sourcePolicy && !options.sourcePolicy.publicationAllowed) {
    state = 'held';
    reasons.push('source_publication_authority_withheld', ...options.sourcePolicy.reasons);
  } else if (!eligibility.isPublicEligible(resource, nowIso)) {
    state = 'quarantined';
    reasons.push('failed_public_eligibility');
  } else {
    state = 'qualified';
    reasons.push(`qualified:${policyVersion}:score_${rubric.total}`);
  }

  return {
    state,
    reasons,
    rubric,
    resource,
    defaultVisible: eligibility.isDefaultCatalogVisible(resource, nowIso),
    contentVersion,
    policyVersion,
    injectionSignals
  };
}
