import { safeFetch, SsrfBlockedError } from '../adapters/ssrf.ts';
import type { LookupFn } from '../adapters/ssrf.ts';
import type { LakeDb } from '../lake/db.ts';
import { applyRefinementDecision } from '../lake/repository.ts';
import { redactToString } from '../shared/redact.ts';
import type { CandidateState, IntentAction, Resource } from '../shared/types.ts';

export interface RevalidateOptions {
  policyVersion: string;
  now?: Date | string;
  checkUrls?: boolean;
  fetchFn?: typeof fetch;
  lookupFn?: LookupFn;
  skipDns?: boolean;
  batchSize?: number;
  maxBatches?: number;
  runId?: string | null;
}

export interface RevalidateResult {
  checked: number;
  expired: number;
  withdrawn: number;
  rejected: number;
  quarantined: number;
  unchanged: number;
  intentsStaged: number;
}

export async function revalidateCandidates(
  db: LakeDb,
  options: RevalidateOptions
): Promise<RevalidateResult> {
  const nowIso =
    typeof options.now === 'string'
      ? options.now
      : options.now instanceof Date
        ? options.now.toISOString()
        : new Date().toISOString();
  const nowMs = Date.parse(nowIso);
  const batchSize = Math.max(1, options.batchSize ?? 100);
  const maxBatches = Math.max(1, options.maxBatches ?? 1000);

  let checked = 0;
  let expired = 0;
  let withdrawn = 0;
  let rejected = 0;
  let quarantined = 0;
  let unchanged = 0;
  let intentsStaged = 0;
  let lastId = 0;
  let batchesRun = 0;

  while (batchesRun < maxBatches) {
    const rowsRes = await db.executeRead(
      `SELECT * FROM lake_candidates
       WHERE id > ? AND state IN ('qualified', 'published', 'updated')
       ORDER BY id ASC LIMIT ?`,
      [lastId, batchSize]
    );
    if (rowsRes.rows.length === 0) {
      break;
    }
    batchesRun += 1;

    for (const row of rowsRes.rows) {
      const id = Number(row.id);
      lastId = id;
      checked += 1;
      const currentState = String(row.state) as CandidateState;
      const currentPolicyVersion = String(row.policy_version);
      const currentContentVersion = Number(row.content_version);
      const previouslyPublished =
        (row.first_published_at !== null && row.first_published_at !== undefined) ||
        currentState === 'published' ||
        currentState === 'updated';

      const resource = JSON.parse(String(row.metadata_json)) as Resource;

      let nextState: CandidateState | null = null;
      let intentAction: IntentAction | null = null;
      let reason = '';

      // 1. Expired time_limited_event
      if (resource.event && resource.event.ends_at != null) {
        const endsMs = Date.parse(resource.event.ends_at);
        if (!Number.isFinite(endsMs) || !Number.isFinite(nowMs) || endsMs <= nowMs) {
          nextState = 'expired';
          intentAction = previouslyPublished ? 'expire' : null;
          reason = 'time_limited_event_expired';
        }
      }

      // 2. Changed access -> paid_only or expired
      if (!nextState && resource.access?.class === 'paid_only') {
        nextState = previouslyPublished ? 'withdrawn' : 'rejected';
        intentAction = previouslyPublished ? 'withdraw' : null;
        reason = 'access_changed_to_paid_only';
      } else if (!nextState && resource.access?.class === 'expired') {
        nextState = 'expired';
        intentAction = previouslyPublished ? 'expire' : null;
        reason = 'access_changed_to_expired';
      }

      // 3. Archived or deleted repo / resource
      if (!nextState && resource.metrics?.archived === true) {
        nextState = 'quarantined';
        intentAction = previouslyPublished ? 'withdraw' : null;
        reason = 'upstream_repo_archived';
      }

      if (!nextState && resource.safety_flags?.includes('upstream_deleted')) {
        nextState = previouslyPublished ? 'withdrawn' : 'rejected';
        intentAction = previouslyPublished ? 'withdraw' : null;
        reason = 'upstream_resource_deleted';
      }

      // 4. Optional SSRF-safe HTTP re-check (redirect: 'manual')
      if (!nextState && options.checkUrls) {
        try {
          let res = await safeFetch(resource.canonical_url, {
            method: 'HEAD',
            fetchFn: options.fetchFn,
            lookupFn: options.lookupFn,
            skipDns: options.skipDns
          });
          if (res.status === 405) {
            res = await safeFetch(resource.canonical_url, {
              method: 'GET',
              fetchFn: options.fetchFn,
              lookupFn: options.lookupFn,
              skipDns: options.skipDns
            });
          }
          if (res.status === 404 || res.status === 410) {
            nextState = 'expired';
            intentAction = previouslyPublished ? 'expire' : null;
            reason = `upstream_dead_link_http_${res.status}`;
          }
        } catch (err) {
          if (err instanceof SsrfBlockedError) {
            nextState = 'quarantined';
            intentAction = previouslyPublished ? 'withdraw' : null;
            reason = `revalidation_ssrf_blocked:${err.code}`;
          } else {
            nextState = 'quarantined';
            intentAction = null;
            reason = `revalidation_fetch_error:${redactToString(err)}`;
          }
        }
      }

      if (!nextState) {
        unchanged += 1;
        continue;
      }

      const updatedResource: Resource = {
        ...resource,
        status: nextState === 'expired' ? 'expired' : nextState === 'withdrawn' ? 'withdrawn' : resource.status,
        updated_at: nowIso,
        content_version: currentContentVersion + 1
      };

      const decRes = await applyRefinementDecision(db, {
        candidateId: id,
        stableId: String(row.stable_id),
        fromState: currentState,
        toState: nextState,
        expectedState: currentState,
        expectedPolicyVersion: currentPolicyVersion,
        policyVersion: options.policyVersion,
        contentVersion: currentContentVersion + 1,
        reason,
        decidedAt: nowIso,
        runId: options.runId ?? null,
        accessClass: updatedResource.access.class,
        licenseSpdx: updatedResource.license.spdx,
        licenseEvidenceUrl: updatedResource.license.evidence_url,
        freeAccessEvidenceUrl: updatedResource.access.evidence_url,
        metadataJson: JSON.stringify(updatedResource),
        intent: intentAction
          ? {
              action: intentAction,
              payload: {
                stable_id: updatedResource.stable_id,
                slug: updatedResource.slug,
                title: updatedResource.title,
                reason: intentAction === 'expire' ? 'expired' : 'withdrawn',
                at: nowIso
              }
            }
          : null
      });

      if (decRes.updated) {
        if (nextState === 'expired') expired += 1;
        else if (nextState === 'withdrawn') withdrawn += 1;
        else if (nextState === 'rejected') rejected += 1;
        else if (nextState === 'quarantined') quarantined += 1;
        if (decRes.intentKey) intentsStaged += 1;
      }
    }
  }

  return {
    checked,
    expired,
    withdrawn,
    rejected,
    quarantined,
    unchanged,
    intentsStaged
  };
}
