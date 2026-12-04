import type { LakeDb } from '../lake/db.ts';
import type { RawCandidateInput, SourceEntry, SourceKind } from '../shared/types.ts';
import type { LookupFn } from './ssrf.ts';

export type AdapterRunStatus =
  | 'ok'
  | 'partial'
  | 'not_modified'
  | 'rate_limited'
  | 'paused'
  | 'blocked'
  | 'skipped_not_configured'
  | 'failed';

export interface QuotaHeadroom {
  limit: number | null;
  remaining: number | null;
  resetAt: string | null;
  percentRemaining: number | null;
}

export interface AdapterIngestResult {
  adapterId: string;
  sourceId: string;
  status: AdapterRunStatus;
  reason?: string;
  coverageNote?: string;
  fetched: number;
  observed: number;
  candidates: RawCandidateInput[];
  errors: string[];
  quotaHeadroom?: QuotaHeadroom | null;
  cursor?: string | null;
  etag?: string | null;
}

export interface AdapterContext {
  db?: LakeDb | null;
  source?: SourceEntry | null;
  contentDir?: string;
  schemasDir?: string;
  githubToken?: string | null;
  githubApiBaseUrl?: string;
  allowUnauthenticated?: boolean;
  now?: Date | string;
  fetchFn?: typeof fetch;
  lookupFn?: LookupFn;
  skipDns?: boolean;
  maxPages?: number;
  perPage?: number;
  queries?: string[];
  fetchMaxBytes?: number;
  fetchTtlDays?: number;
  /** Injected wait used for request spacing (tests pass a no-op or recorder). */
  sleepFn?: (ms: number) => Promise<void>;
}

export interface Adapter {
  readonly id: string;
  readonly kind: SourceKind;
  ingest(ctx: AdapterContext): Promise<AdapterIngestResult>;
}

export interface SourcePolicyEvaluation {
  known: boolean;
  collectionAllowed: boolean;
  publicationAllowed: boolean;
  reasons: string[];
}

const COLLECTION_ALLOWED_OPERATIONAL_STATES = new Set([
  'active',
  'shadow',
  'review_due',
  'degraded'
]);

const PUBLICATION_ALLOWED_COMPLIANCE_STATES = new Set(['allowed', 'conditional']);

export function evaluateSourcePolicy(
  source: SourceEntry | null | undefined,
  now: Date | string = new Date()
): SourcePolicyEvaluation {
  if (!source) {
    return {
      known: false,
      collectionAllowed: false,
      publicationAllowed: false,
      reasons: ['unknown_source']
    };
  }

  const reasons: string[] = [];
  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime();
  const leaseMs = Date.parse(source.lease_expires_at);

  let collectionAllowed = true;
  let publicationAllowed = true;

  if (source.kill_switch === true) {
    collectionAllowed = false;
    publicationAllowed = false;
    reasons.push('kill_switch_active');
  }

  if (source.opt_out === true) {
    collectionAllowed = false;
    publicationAllowed = false;
    reasons.push('source_opted_out');
  }

  if (source.collection_allowed !== true) {
    collectionAllowed = false;
    reasons.push('collection_not_allowed');
  }

  if (!COLLECTION_ALLOWED_OPERATIONAL_STATES.has(source.operational_state)) {
    collectionAllowed = false;
    reasons.push(`collection_disallowed_operational_state_${source.operational_state}`);
  }

  if (source.publication_allowed !== true) {
    publicationAllowed = false;
    reasons.push('publication_not_allowed');
  }

  if (!PUBLICATION_ALLOWED_COMPLIANCE_STATES.has(source.compliance_state)) {
    publicationAllowed = false;
    reasons.push(`publication_disallowed_compliance_state_${source.compliance_state}`);
  }

  if (source.operational_state !== 'active') {
    publicationAllowed = false;
    reasons.push(`publication_requires_active_state_got_${source.operational_state}`);
  }

  if (!Number.isFinite(nowMs) || !Number.isFinite(leaseMs) || leaseMs <= nowMs) {
    publicationAllowed = false;
    reasons.push('source_lease_expired');
  }

  return {
    known: true,
    collectionAllowed,
    publicationAllowed,
    reasons
  };
}
