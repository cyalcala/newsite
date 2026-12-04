import type { LakeDb } from '../lake/db.ts';
import {
  getCursor,
  recordFetch,
  recordSightingAndCandidate,
  recordSourceHealth,
  setCursor,
  upsertSource
} from '../lake/repository.ts';
import { getRiverConfig } from '../shared/config.ts';
import { computeCanonicalUrlHash, sha256Hex } from '../shared/hash.ts';
import { redactToString } from '../shared/redact.ts';
import type {
  AccessClass,
  CommercialUse,
  Journey,
  RawCandidateInput,
  ResourceType,
  SourceEntry,
  VerificationLevel
} from '../shared/types.ts';
import { createRequestSpacer, validateRateBudget } from './rate-budget.ts';
import { safeFetch } from './ssrf.ts';
import { evaluateSourcePolicy } from './types.ts';
import type {
  Adapter,
  AdapterContext,
  AdapterIngestResult,
  QuotaHeadroom
} from './types.ts';

export interface GitHubRepoPayload {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  archived: boolean;
  disabled?: boolean;
  pushed_at: string | null;
  updated_at: string;
  created_at?: string;
  topics?: string[];
  language?: string | null;
  homepage?: string | null;
  owner: {
    login: string;
    html_url: string;
  };
  license?: {
    key: string;
    name: string;
    spdx_id: string | null;
    url: string | null;
  } | null;
  latest_release?: {
    tag_name: string;
    published_at: string;
    html_url: string;
  } | null;
}

export interface GitHubCursorState {
  queryIndex: number;
  page: number;
  etag: string | null;
  etagsByQuery?: Record<string, string>;
  lastWindowEnd: string | null;
}

function parseIntHeader(value: string | null): number | null {
  if (value === null) return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function extractQuotaHeadroom(headers: Headers): QuotaHeadroom {
  const limit = parseIntHeader(headers.get('x-ratelimit-limit'));
  const remaining = parseIntHeader(headers.get('x-ratelimit-remaining'));
  const resetEpoch = parseIntHeader(headers.get('x-ratelimit-reset'));
  const resetAt = resetEpoch !== null ? new Date(resetEpoch * 1000).toISOString() : null;
  const percentRemaining =
    limit !== null && limit > 0 && remaining !== null
      ? Math.round((remaining / limit) * 10000) / 100
      : null;
  return { limit, remaining, resetAt, percentRemaining };
}

function isQuotaLow(headroom: QuotaHeadroom): boolean {
  if (headroom.remaining === null) return false;
  if (headroom.remaining <= 0) return true;
  if (headroom.limit !== null && headroom.limit > 0) {
    return headroom.remaining <= Math.max(1, Math.floor(headroom.limit * 0.1));
  }
  return false;
}

function inferJourneys(topics: string[], description: string): Journey[] {
  const text = `${topics.join(' ')} ${description}`.toLowerCase();
  const journeys: Journey[] = [];
  if (/\b(course|tutorial|learn|guide|curriculum|study)\b/.test(text)) journeys.push('learn');
  if (/\b(image|video|audio|music|design|creative|art|diffusion)\b/.test(text)) journeys.push('create');
  if (/\b(agent|sdk|framework|inference|llm|rag|model|cli|api)\b/.test(text)) journeys.push('build');
  if (/\b(freelance|business|workflow|automation|productivity|marketing)\b/.test(text)) {
    journeys.push('earn');
  }
  if (/\b(community|forum|meetup|events|cohort)\b/.test(text)) journeys.push('connect');
  return journeys.length > 0 ? journeys : ['build'];
}

function inferResourceType(topics: string[], description: string): ResourceType {
  const text = `${topics.join(' ')} ${description}`.toLowerCase();
  if (/\b(course|curriculum|syllabus)\b/.test(text)) return 'public_course';
  if (/\b(tutorial|walkthrough)\b/.test(text)) return 'tutorial';
  if (/\b(prompt|prompts)\b/.test(text)) return 'prompt';
  if (/\b(template|starter|boilerplate)\b/.test(text)) return 'template';
  if (/\b(workflow|pipeline)\b/.test(text)) return 'workflow';
  return 'repo';
}

function toSafeSlug(fullName: string, repoId: number): string {
  const base = fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return base.length >= 2 ? base : `gh-${repoId}`;
}

function topicToCategorySlug(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'ai-tools';
}

const OSI_OPEN_SOURCE_SPDX = new Set([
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

function classifyGitHubLicense(spdx: string | null): {
  accessClass: AccessClass;
  commercialUse: CommercialUse;
  freePortion: string | null;
  verificationLevel: VerificationLevel;
} {
  if (!spdx) {
    return {
      accessClass: 'unknown',
      commercialUse: 'unknown',
      freePortion: null,
      verificationLevel: 'discovered'
    };
  }
  const upper = spdx.toUpperCase();
  if (OSI_OPEN_SOURCE_SPDX.has(upper)) {
    return {
      accessClass: 'osi_open_source',
      commercialUse: 'allowed',
      freePortion: `Repository licensed under ${spdx}`,
      verificationLevel: 'source_verified'
    };
  }
  if (/(?:^|-)NC(?:$|-)|NONCOMMERCIAL/i.test(upper)) {
    return {
      accessClass: 'personal_noncommercial',
      commercialUse: 'noncommercial_only',
      freePortion: `Repository licensed under ${spdx} (non-commercial)`,
      verificationLevel: 'source_verified'
    };
  }
  if (SOURCE_AVAILABLE_SPDX.has(upper)) {
    return {
      accessClass: 'source_available',
      commercialUse: 'restricted',
      freePortion: `Repository licensed under ${spdx} (source-available)`,
      verificationLevel: 'source_verified'
    };
  }
  return {
    accessClass: 'unknown',
    commercialUse: 'unknown',
    freePortion: null,
    verificationLevel: 'discovered'
  };
}

async function incrementSourceFailureHealth(
  db: LakeDb,
  sourceId: string,
  health: string,
  extra: { etag?: string | null; cursorJson?: string | null; cursorUpdatedAt?: string | null },
  nowIso: string
): Promise<void> {
  const existing = await db.executeRead(
    'SELECT consecutive_failures FROM lake_sources WHERE source_id = ?',
    [sourceId]
  );
  const prev = existing.rows.length > 0 ? Number(existing.rows[0].consecutive_failures ?? 0) : 0;
  const nextFailures = (Number.isFinite(prev) && prev >= 0 ? prev : 0) + 1;
  await recordSourceHealth(db, sourceId, {
    health,
    consecutiveFailures: nextFailures,
    etag: extra.etag,
    cursorJson: extra.cursorJson,
    cursorUpdatedAt: extra.cursorUpdatedAt,
    updatedAt: nowIso
  });
}

export function normalizeGitHubRepoToCandidate(
  repo: GitHubRepoPayload,
  sourceId: string,
  nowIso: string
): RawCandidateInput {
  const spdxRaw = repo.license?.spdx_id ?? null;
  const spdx =
    spdxRaw && spdxRaw !== 'NOASSERTION' && spdxRaw.trim() !== '' ? spdxRaw.trim() : null;
  const topics = Array.isArray(repo.topics)
    ? repo.topics.filter((t) => typeof t === 'string' && t.trim() !== '').slice(0, 20)
    : [];
  const description = (repo.description ?? '').trim() || `${repo.full_name} repository`;
  const licenseInfo = classifyGitHubLicense(spdx);

  const licenseEvidenceUrl = `${repo.html_url}`;

  const evidenceUrls = [repo.html_url];
  if (repo.latest_release?.html_url) {
    evidenceUrls.push(repo.latest_release.html_url);
  }

  return {
    stable_id: `github:repo:${repo.id}`,
    upstream_id: String(repo.id),
    slug: toSafeSlug(repo.full_name, repo.id),
    title: repo.name || repo.full_name,
    summary: description.slice(0, 600),
    canonical_url: repo.html_url,
    source_id: sourceId,
    contributor: {
      name: repo.owner.login,
      url: repo.owner.html_url
    },
    resource_type: inferResourceType(topics, description),
    journeys: inferJourneys(topics, description),
    categories: topics.length > 0 ? [topicToCategorySlug(topics[0])] : ['open-source-ai'],
    tags: topics,
    use_cases: [description.slice(0, 160)],
    skill_level: 'intermediate',
    audience: ['developers', 'builders'],
    access: {
      class: licenseInfo.accessClass,
      limits: 'Public repository metadata; local or cloud compute required to run code',
      registration_required: false,
      account_required: false,
      cost_notes: 'Source code hosted publicly on GitHub',
      region: null,
      free_portion: licenseInfo.freePortion,
      upsell: null,
      evidence_url: repo.html_url
    },
    license: {
      spdx,
      code: spdx,
      weights: null,
      content: null,
      commercial_use: licenseInfo.commercialUse,
      evidence_url: licenseEvidenceUrl
    },
    requirements: {
      os: ['cross_platform'],
      hardware: null,
      gpu_required: null,
      phone_friendly: false,
      setup: 'github_repo'
    },
    event: null,
    verification: {
      level: licenseInfo.verificationLevel,
      last_verified_at: nowIso,
      evidence_urls: evidenceUrls
    },
    first_discovered_at: nowIso,
    upstream_updated_at: repo.pushed_at ?? repo.updated_at ?? null,
    updated_at: nowIso,
    metrics: {
      github_stars: repo.stargazers_count ?? 0,
      forks: repo.forks_count ?? 0,
      archived: Boolean(repo.archived),
      last_push_at: repo.pushed_at ?? repo.updated_at ?? null
    },
    related: {
      kits: [],
      tracks: [],
      lab: []
    },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: repo.disabled ? ['upstream_disabled'] : []
  };
}

export class GitHubAdapter implements Adapter {
  readonly id = 'github';
  readonly kind = 'github_api' as const;

  async ingest(ctx: AdapterContext): Promise<AdapterIngestResult> {
    const config = getRiverConfig();
    const rawToken = ctx.githubToken !== undefined ? ctx.githubToken : config.githubToken;
    const trimmedToken = typeof rawToken === 'string' ? rawToken.trim() : '';
    const token = trimmedToken.length > 0 ? trimmedToken : null;
    const nowIso =
      typeof ctx.now === 'string'
        ? ctx.now
        : ctx.now instanceof Date
          ? ctx.now.toISOString()
          : new Date().toISOString();

    const source: SourceEntry = ctx.source ?? {
      source_id: 'github_topics_ai',
      name: 'GitHub Public AI Topics',
      kind: 'github_api',
      allowed_hosts: ['api.github.com', 'github.com'],
      terms_evidence: {
        url: 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
        sha256: 'a'.repeat(64),
        captured_at: nowIso,
        robots_checked: true
      },
      collection_allowed: true,
      publication_allowed: true,
      compliance_state: 'allowed',
      operational_state: 'active',
      content_scope: 'metadata_only',
      rate_budget: {
        requests_per_hour: 120,
        requests_per_run: 10,
        min_interval_seconds: 1
      },
      cadence: 'hourly',
      kill_switch: false,
      lease_expires_at: '2099-01-01T00:00:00Z'
    };

    if (!token && !ctx.allowUnauthenticated) {
      return {
        adapterId: this.id,
        sourceId: source.source_id,
        status: 'skipped_not_configured',
        reason: 'missing_github_token',
        coverageNote: 'partitioned_sample_non_exhaustive',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: []
      };
    }

    const policy = evaluateSourcePolicy(source, nowIso);
    if (!policy.collectionAllowed) {
      return {
        adapterId: this.id,
        sourceId: source.source_id,
        status: source.kill_switch || source.operational_state === 'paused' ? 'paused' : 'blocked',
        reason: policy.reasons.join(','),
        coverageNote: 'partitioned_sample_non_exhaustive',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: []
      };
    }

    const budget = validateRateBudget(source.rate_budget);
    if (!budget.ok) {
      return {
        adapterId: this.id,
        sourceId: source.source_id,
        status: 'blocked',
        reason: budget.reason,
        coverageNote: 'partitioned_sample_non_exhaustive',
        fetched: 0,
        observed: 0,
        candidates: [],
        errors: []
      };
    }
    const beforeRequest = createRequestSpacer(budget.minIntervalMs, ctx.sleepFn);

    if (ctx.db) {
      await upsertSource(ctx.db, {
        sourceId: source.source_id,
        kind: source.kind,
        endpoint: ctx.githubApiBaseUrl ?? config.githubApiBaseUrl,
        collectionAllowed: policy.collectionAllowed,
        rateBudgetPerHour: source.rate_budget.requests_per_hour,
        paused: source.kill_switch || source.operational_state === 'paused',
        updatedAt: nowIso
      });
    }

    const baseUrl = (ctx.githubApiBaseUrl ?? config.githubApiBaseUrl).replace(/\/+$/, '');
    const queries = ctx.queries ?? [
      'topic:ai-tools stars:>=50 archived:false',
      'topic:llm stars:>=100 archived:false'
    ];
    const perPage = Math.min(100, Math.max(1, ctx.perPage ?? 30));
    const maxPages = Math.max(
      1,
      Math.min(ctx.maxPages ?? budget.requestsPerRun, budget.requestsPerRun)
    );

    const cursorKey = `github:${source.source_id}:cursor`;
    let etagsByQuery: Record<string, string> = {};
    let cursorState: GitHubCursorState = {
      queryIndex: 0,
      page: 1,
      etag: null,
      etagsByQuery,
      lastWindowEnd: null
    };

    if (ctx.db) {
      const stored = await getCursor(ctx.db, cursorKey);
      if (stored) {
        try {
          const parsed = JSON.parse(stored.value) as Partial<GitHubCursorState>;
          const storedEtags: Record<string, string> = {};
          if (parsed.etagsByQuery && typeof parsed.etagsByQuery === 'object' && !Array.isArray(parsed.etagsByQuery)) {
            for (const [k, v] of Object.entries(parsed.etagsByQuery)) {
              if (typeof v === 'string' && v.length > 0) {
                storedEtags[k] = v;
              }
            }
          }
          const qIdx = typeof parsed.queryIndex === 'number' && parsed.queryIndex >= 0 ? parsed.queryIndex : 0;
          if (parsed.etagsByQuery === undefined && typeof parsed.etag === 'string' && queries[qIdx]) {
            storedEtags[queries[qIdx]] = parsed.etag;
          }
          etagsByQuery = storedEtags;
          cursorState = {
            queryIndex: qIdx,
            page: typeof parsed.page === 'number' && parsed.page >= 1 ? parsed.page : 1,
            etag: typeof parsed.etag === 'string' ? parsed.etag : null,
            etagsByQuery,
            lastWindowEnd: typeof parsed.lastWindowEnd === 'string' ? parsed.lastWindowEnd : null
          };
        } catch {
          // Reset corrupt cursor cleanly
        }
      }
    }

    const candidates: RawCandidateInput[] = [];
    const seenRepoIds = new Set<number>();
    const errors: string[] = [];
    let fetched = 0;
    let requestsMade = 0;
    let lastQuotaHeadroom: QuotaHeadroom | null = null;
    let lastEtag: string | null = cursorState.etag;
    let rateLimited = false;
    let notModifiedCount = 0;

    for (let qi = cursorState.queryIndex; qi < queries.length; qi += 1) {
      if (requestsMade >= maxPages || rateLimited) break;
      const q = queries[qi];
      let page = qi === cursorState.queryIndex ? cursorState.page : 1;

      while (requestsMade < maxPages) {
        const searchUrl = `${baseUrl}/search/repositories?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=${perPage}&page=${page}`;
        const headers: Record<string, string> = {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'cyrusalcala-river-bot/1.0',
          'X-GitHub-Api-Version': '2022-11-28'
        };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const queryEtag = etagsByQuery[q] ?? null;
        if (queryEtag && page === 1) {
          headers['If-None-Match'] = queryEtag;
        }

        let response: Response;
        try {
          await beforeRequest();
          requestsMade += 1;
          response = await safeFetch(searchUrl, {
            method: 'GET',
            headers,
            allowedHosts: source.allowed_hosts,
            allowedEndpoints: source.allowed_endpoints,
            lookupFn: ctx.lookupFn,
            skipDns: ctx.skipDns,
            fetchFn: ctx.fetchFn
          });
        } catch (err) {
          errors.push(redactToString(err, token ? [token] : undefined));
          if (ctx.db) {
            await incrementSourceFailureHealth(ctx.db, source.source_id, 'degraded', {}, nowIso);
          }
          break;
        }

        lastQuotaHeadroom = extractQuotaHeadroom(response.headers);
        const respEtag = response.headers.get('etag');
        if (respEtag) {
          lastEtag = respEtag;
          etagsByQuery[q] = respEtag;
        }

        if (response.status === 304) {
          notModifiedCount += 1;
          const nextQi = qi + 1 < queries.length ? qi + 1 : 0;
          const nextQ = queries[nextQi];
          const nextEtag = nextQ ? (etagsByQuery[nextQ] ?? null) : null;
          cursorState = {
            queryIndex: nextQi,
            page: 1,
            etag: nextEtag,
            etagsByQuery: { ...etagsByQuery },
            lastWindowEnd: nowIso
          };
          if (ctx.db) {
            await setCursor(ctx.db, cursorKey, JSON.stringify(cursorState), nowIso);
            await recordSourceHealth(ctx.db, source.source_id, {
              health: 'healthy',
              consecutiveFailures: 0,
              etag: etagsByQuery[q] ?? null,
              cursorJson: JSON.stringify(cursorState),
              cursorUpdatedAt: nowIso,
              updatedAt: nowIso
            });
          }
          break;
        }

        if (response.status === 403 || response.status === 429) {
          rateLimited = true;
          const retryAfter = response.headers.get('retry-after');
          errors.push(
            `GitHub API rate limit HTTP ${response.status}${retryAfter ? ` (retry-after=${retryAfter}s)` : ''}`
          );
          cursorState = {
            queryIndex: qi,
            page,
            etag: etagsByQuery[q] ?? null,
            etagsByQuery: { ...etagsByQuery },
            lastWindowEnd: cursorState.lastWindowEnd
          };
          if (ctx.db) {
            await setCursor(ctx.db, cursorKey, JSON.stringify(cursorState), nowIso);
            await incrementSourceFailureHealth(
              ctx.db,
              source.source_id,
              'rate_limited',
              {
                etag: etagsByQuery[q] ?? null,
                cursorJson: JSON.stringify(cursorState),
                cursorUpdatedAt: nowIso
              },
              nowIso
            );
          }
          break;
        }

        if (!response.ok) {
          errors.push(`GitHub API HTTP ${response.status}`);
          if (ctx.db) {
            await incrementSourceFailureHealth(ctx.db, source.source_id, 'degraded', {}, nowIso);
          }
          break;
        }

        const bodyText = await response.text();
        let parsedBody: { items?: GitHubRepoPayload[]; total_count?: number };
        try {
          parsedBody = JSON.parse(bodyText) as { items?: GitHubRepoPayload[]; total_count?: number };
        } catch (err) {
          errors.push(`Invalid GitHub JSON response: ${redactToString(err)}`);
          break;
        }

        const items = Array.isArray(parsedBody.items) ? parsedBody.items : [];
        let fetchId: number | null = null;
        if (ctx.db) {
          const fetchRec = await recordFetch(ctx.db, {
            sourceId: source.source_id,
            fetchUrl: searchUrl,
            httpStatus: response.status,
            fetchedAt: nowIso,
            etag: respEtag,
            payload: bodyText,
            maxBytes: ctx.fetchMaxBytes,
            ttlDays: ctx.fetchTtlDays
          });
          fetchId = fetchRec.id;
        }
        fetched += items.length;

        for (const repo of items) {
          if (!repo || typeof repo.id !== 'number' || typeof repo.html_url !== 'string') continue;
          if (seenRepoIds.has(repo.id)) continue;
          seenRepoIds.add(repo.id);

          const candidate = normalizeGitHubRepoToCandidate(repo, source.source_id, nowIso);
          candidates.push(candidate);

          if (ctx.db) {
            await recordSightingAndCandidate(ctx.db, {
              stableId: candidate.stable_id!,
              canonicalUrl: candidate.canonical_url,
              canonicalUrlHash: computeCanonicalUrlHash(candidate.canonical_url),
              sourceId: source.source_id,
              upstreamId: candidate.upstream_id,
              title: candidate.title,
              summary: candidate.summary,
              resourceType: candidate.resource_type,
              accessClass: candidate.access.class ?? 'unknown',
              licenseSpdx: candidate.license?.spdx ?? null,
              licenseEvidenceUrl: candidate.license?.evidence_url ?? null,
              freeAccessEvidenceUrl: candidate.access.evidence_url ?? null,
              discoveredAt: nowIso,
              upstreamUpdatedAt: candidate.upstream_updated_at,
              verifiedAt: nowIso,
              seenAt: nowIso,
              fetchId,
              initialState: 'observed',
              metadataJson: JSON.stringify(candidate),
              observationSha256: sha256Hex(JSON.stringify(repo))
            });
          }
        }

        const hasMorePages = items.length === perPage;
        const nextQi = qi + 1 < queries.length ? qi + 1 : 0;
        const nextQ = queries[nextQi];
        cursorState = hasMorePages
          ? {
              queryIndex: qi,
              page: page + 1,
              etag: etagsByQuery[q] ?? null,
              etagsByQuery: { ...etagsByQuery },
              lastWindowEnd: nowIso
            }
          : {
              queryIndex: nextQi,
              page: 1,
              etag: nextQ ? (etagsByQuery[nextQ] ?? null) : null,
              etagsByQuery: { ...etagsByQuery },
              lastWindowEnd: nowIso
            };

        if (ctx.db) {
          await setCursor(ctx.db, cursorKey, JSON.stringify(cursorState), nowIso);
          await recordSourceHealth(ctx.db, source.source_id, {
            health: isQuotaLow(lastQuotaHeadroom) ? 'quota_low' : 'healthy',
            consecutiveFailures: 0,
            etag: etagsByQuery[q] ?? null,
            cursorJson: JSON.stringify(cursorState),
            cursorUpdatedAt: nowIso,
            updatedAt: nowIso
          });
        }

        if (isQuotaLow(lastQuotaHeadroom)) {
          rateLimited = true;
          break;
        }

        if (!hasMorePages) {
          break;
        }
        page += 1;
      }
    }

    let status: AdapterIngestResult['status'] = 'ok';
    if (rateLimited && candidates.length === 0) {
      status = 'rate_limited';
    } else if (rateLimited || (errors.length > 0 && candidates.length > 0)) {
      status = 'partial';
    } else if (errors.length > 0 && candidates.length === 0) {
      status = 'failed';
    } else if (notModifiedCount > 0 && candidates.length === 0 && errors.length === 0) {
      status = 'not_modified';
    }

    return {
      adapterId: this.id,
      sourceId: source.source_id,
      status,
      coverageNote: 'partitioned_sample_non_exhaustive',
      fetched,
      observed: candidates.length,
      candidates,
      errors,
      quotaHeadroom: lastQuotaHeadroom,
      cursor: JSON.stringify(cursorState),
      etag: lastEtag
    };
  }
}
