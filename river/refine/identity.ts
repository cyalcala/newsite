import { computeCanonicalUrlHash } from '../shared/hash.ts';
import type { RawCandidateInput } from '../shared/types.ts';
import { tryCanonicalizeUrl } from './canonicalize.ts';

const VALID_STABLE_ID_RE = /^[a-z0-9_]+:[a-zA-Z0-9._:/-]+$/;

export interface ResolvedIdentity {
  stableId: string;
  canonicalUrl: string;
  canonicalUrlHash: string;
  validUrl: boolean;
  urlError: string | null;
}

export function resolveIdentity(candidate: Pick<RawCandidateInput, 'stable_id' | 'source_id' | 'upstream_id' | 'canonical_url'>): ResolvedIdentity {
  const canon = tryCanonicalizeUrl(candidate.canonical_url);
  const canonicalUrl = canon.ok ? canon.url : candidate.canonical_url;
  const canonicalUrlHash = canon.ok ? canon.hash : computeCanonicalUrlHash(String(candidate.canonical_url ?? ''));

  let stableId: string;
  if (candidate.stable_id && VALID_STABLE_ID_RE.test(candidate.stable_id)) {
    stableId = candidate.stable_id;
  } else if (candidate.upstream_id && candidate.source_id) {
    const cleanUpstream = candidate.upstream_id.replace(/[^a-zA-Z0-9._:/-]/g, '-');
    stableId = `${candidate.source_id}:${cleanUpstream}`;
  } else {
    stableId = `url:${canonicalUrlHash.slice(0, 24)}`;
  }

  return {
    stableId,
    canonicalUrl,
    canonicalUrlHash,
    validUrl: canon.ok,
    urlError: canon.ok === false ? canon.error : null
  };
}

export interface MergeCandidatesResult {
  merged: RawCandidateInput;
  conflicts: string[];
  hasConflict: boolean;
}

function uniqueStrings<T extends string>(a: readonly T[] = [], b: readonly T[] = []): T[] {
  return [...new Set([...a, ...b])];
}

function earlierIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  const ams = Date.parse(a);
  const bms = Date.parse(b);
  if (!Number.isFinite(ams)) return b;
  if (!Number.isFinite(bms)) return a;
  return ams <= bms ? a : b;
}

function laterNullableIso(a?: string | null, b?: string | null): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  const ams = Date.parse(a);
  const bms = Date.parse(b);
  if (!Number.isFinite(ams)) return b;
  if (!Number.isFinite(bms)) return a;
  return ams >= bms ? a : b;
}

function normalizeSpdx(spdx?: string | null): string | null {
  if (!spdx) return null;
  const trimmed = spdx.trim();
  if (!trimmed || trimmed.toUpperCase() === 'NOASSERTION') return null;
  return trimmed;
}

export function mergeCandidates(
  existing: RawCandidateInput,
  incoming: RawCandidateInput
): MergeCandidatesResult {
  const conflicts: string[] = [...(existing.conflicts ?? []), ...(incoming.conflicts ?? [])];

  const existingAccess = existing.access?.class;
  const incomingAccess = incoming.access?.class;
  const existingHasKnownAccess = Boolean(existingAccess && existingAccess !== 'unknown');
  const incomingHasKnownAccess = Boolean(incomingAccess && incomingAccess !== 'unknown');
  if (
    existingHasKnownAccess &&
    incomingHasKnownAccess &&
    existingAccess !== incomingAccess
  ) {
    conflicts.push(`access_class_conflict:${existingAccess}_vs_${incomingAccess}`);
  }

  const existingSpdx = normalizeSpdx(existing.license?.spdx);
  const incomingSpdx = normalizeSpdx(incoming.license?.spdx);
  if (existingSpdx && incomingSpdx && existingSpdx !== incomingSpdx) {
    conflicts.push(`license_spdx_conflict:${existingSpdx}_vs_${incomingSpdx}`);
  }

  const existingCommercial = existing.license?.commercial_use;
  const incomingCommercial = incoming.license?.commercial_use;
  if (
    existingCommercial &&
    incomingCommercial &&
    existingCommercial !== 'unknown' &&
    incomingCommercial !== 'unknown' &&
    existingCommercial !== incomingCommercial
  ) {
    conflicts.push(`commercial_use_conflict:${existingCommercial}_vs_${incomingCommercial}`);
  }

  const existingCanon = tryCanonicalizeUrl(existing.canonical_url);
  const incomingCanon = tryCanonicalizeUrl(incoming.canonical_url);
  if (existingCanon.ok && incomingCanon.ok) {
    const existingHost = new URL(existingCanon.url).hostname;
    const incomingHost = new URL(incomingCanon.url).hostname;
    if (existingHost !== incomingHost) {
      conflicts.push(`canonical_host_conflict:${existingHost}_vs_${incomingHost}`);
    }
  }

  const uniqueConflicts = [...new Set(conflicts)];

  const mergedAccess =
    existingHasKnownAccess && !incomingHasKnownAccess
      ? {
          ...incoming.access,
          ...existing.access,
          evidence_url: existing.access?.evidence_url || incoming.access?.evidence_url || ''
        }
      : {
          ...existing.access,
          ...incoming.access,
          class: incomingAccess ?? existingAccess ?? 'unknown',
          limits: incoming.access?.limits ?? existing.access?.limits ?? null,
          registration_required:
            incoming.access?.registration_required ?? existing.access?.registration_required ?? null,
          account_required:
            incoming.access?.account_required ?? existing.access?.account_required ?? null,
          cost_notes: incoming.access?.cost_notes ?? existing.access?.cost_notes ?? null,
          region: incoming.access?.region ?? existing.access?.region ?? null,
          free_portion: incoming.access?.free_portion ?? existing.access?.free_portion ?? null,
          upsell: incoming.access?.upsell ?? existing.access?.upsell ?? null,
          evidence_url: incoming.access?.evidence_url || existing.access?.evidence_url || ''
        };

  const mergedLicense =
    existingSpdx && !incomingSpdx
      ? {
          ...incoming.license,
          ...existing.license,
          spdx: existingSpdx,
          code: existing.license?.code ?? incoming.license?.code ?? existingSpdx,
          weights: existing.license?.weights ?? incoming.license?.weights ?? null,
          content: existing.license?.content ?? incoming.license?.content ?? null,
          commercial_use:
            existingCommercial && existingCommercial !== 'unknown'
              ? existingCommercial
              : incomingCommercial ?? 'unknown',
          evidence_url: existing.license?.evidence_url || incoming.license?.evidence_url || ''
        }
      : {
          ...existing.license,
          ...incoming.license,
          spdx: incomingSpdx ?? existingSpdx,
          code: incoming.license?.code ?? existing.license?.code ?? (incomingSpdx ?? existingSpdx),
          weights: incoming.license?.weights ?? existing.license?.weights ?? null,
          content: incoming.license?.content ?? existing.license?.content ?? null,
          commercial_use:
            incomingCommercial && incomingCommercial !== 'unknown'
              ? incomingCommercial
              : existingCommercial ?? 'unknown',
          evidence_url: incoming.license?.evidence_url || existing.license?.evidence_url || ''
        };

  const merged: RawCandidateInput = {
    ...existing,
    ...incoming,
    stable_id: existing.stable_id ?? incoming.stable_id,
    first_discovered_at: earlierIso(existing.first_discovered_at, incoming.first_discovered_at),
    first_published_at: existing.first_published_at ?? incoming.first_published_at,
    upstream_updated_at: laterNullableIso(existing.upstream_updated_at, incoming.upstream_updated_at),
    access: mergedAccess,
    license: mergedLicense,
    journeys: uniqueStrings(existing.journeys, incoming.journeys),
    categories: uniqueStrings(existing.categories, incoming.categories),
    tags: uniqueStrings(existing.tags, incoming.tags).slice(0, 20),
    use_cases: uniqueStrings(existing.use_cases, incoming.use_cases).slice(0, 12),
    audience: uniqueStrings(existing.audience, incoming.audience),
    verification: {
      ...existing.verification,
      ...incoming.verification,
      evidence_urls: uniqueStrings(
        existing.verification?.evidence_urls,
        incoming.verification?.evidence_urls
      )
    },
    safety_flags: uniqueStrings(existing.safety_flags, incoming.safety_flags),
    conflicts: uniqueConflicts,
    evidence_history: [
      ...(existing.evidence_history ?? []),
      ...(incoming.evidence_history ?? [])
    ]
  };

  return {
    merged,
    conflicts: uniqueConflicts,
    hasConflict: uniqueConflicts.length > 0
  };
}
