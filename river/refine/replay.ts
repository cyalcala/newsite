import { evaluateSourcePolicy } from '../adapters/types.ts';
import type { LakeDb } from '../lake/db.ts';
import { applyRefinementDecision, getCursor, setCursor } from '../lake/repository.ts';
import { sha256Hex } from '../shared/hash.ts';
import type {
  CandidateState,
  IntentAction,
  RawCandidateInput,
  SourceEntry
} from '../shared/types.ts';
import { classifyCandidate } from './classify.ts';
import type { ClassificationResult } from './classify.ts';

export interface ReplayOptions {
  policyVersion: string;
  batchSize?: number;
  maxBatches?: number;
  cursorKey?: string;
  now?: Date | string;
  runId?: string | null;
  sourceRegistry?: Map<string, SourceEntry>;
  resetCursor?: boolean;
  classifyFn?: (
    raw: RawCandidateInput,
    policyVersion: string,
    now: Date | string,
    row: Record<string, unknown>
  ) => ClassificationResult;
}

export interface ReplayResult {
  policyVersion: string;
  processed: number;
  updated: number;
  unchanged: number;
  conflicts: number;
  decisionsEmitted: number;
  intentsStaged: number;
  batchesRun: number;
  lastCursorId: number;
}

function parseMetadataJson(rawJson: string, row: Record<string, unknown>, pending = false): RawCandidateInput {
  const parsed = JSON.parse(rawJson) as RawCandidateInput;
  // Preserve immutable provenance timestamps stored on the lake_candidates row.
  return {
    ...parsed,
    stable_id: String(row.stable_id),
    source_id: String(row.source_id),
    first_discovered_at: String(row.first_discovered_at),
    upstream_updated_at:
      pending ? parsed.upstream_updated_at ?? null : row.upstream_updated_at != null ? String(row.upstream_updated_at) : parsed.upstream_updated_at ?? null,
    first_published_at:
      row.first_published_at != null ? String(row.first_published_at) : parsed.first_published_at,
    verification: {
      ...parsed.verification,
      last_verified_at: pending ? parsed.verification?.last_verified_at : String(row.last_verified_at)
    }
  };
}

function stableJsonIgnoringUpdatedAt(rawOrObj: string | unknown): string | null {
  try {
    const obj = typeof rawOrObj === 'string' ? (JSON.parse(rawOrObj) as unknown) : rawOrObj;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return JSON.stringify(obj);
    }
    const copy = { ...(obj as Record<string, unknown>) };
    delete copy.updated_at;
    return JSON.stringify(copy);
  } catch {
    return null;
  }
}

export async function replayRefinery(
  db: LakeDb,
  options: ReplayOptions
): Promise<ReplayResult> {
  const batchSize = Math.max(1, options.batchSize ?? 100);
  const maxBatches = Math.max(1, options.maxBatches ?? 1000);
  const cursorKey = options.cursorKey ?? `refinery:replay:${options.policyVersion}`;
  const nowIso =
    typeof options.now === 'string'
      ? options.now
      : options.now instanceof Date
        ? options.now.toISOString()
        : new Date().toISOString();
  const nowMs = Date.parse(nowIso);

  let cursorFloor = 0;
  if (!options.resetCursor) {
    const existingCursor = await getCursor(db, cursorKey);
    if (existingCursor) {
      const parsedId = Number.parseInt(existingCursor.value, 10);
      if (Number.isInteger(parsedId) && parsedId >= 0) {
        cursorFloor = parsedId;
      }
    }
  }

  let processed = 0;
  let updated = 0;
  let unchanged = 0;
  let conflicts = 0;
  let decisionsEmitted = 0;
  let intentsStaged = 0;
  let batchesRun = 0;
  let scannedId = 0;
  let lastCursorId = cursorFloor;

  while (batchesRun < maxBatches) {
    const batchRes = await db.executeRead(
      `SELECT * FROM lake_candidates WHERE id > ?
       UNION ALL SELECT * FROM lake_candidates
         WHERE id > ? AND id <= ? AND pending_observation_json IS NOT NULL
       ORDER BY id ASC LIMIT ?`,
      [Math.max(cursorFloor, scannedId), scannedId, cursorFloor, batchSize]
    );
    if (batchRes.rows.length === 0) {
      break;
    }

    batchesRun += 1;

    for (const row of batchRes.rows) {
      const id = Number(row.id);
      scannedId = id;
      lastCursorId = Math.max(lastCursorId, id);
      processed += 1;

      const currentState = String(row.state) as CandidateState;
      const currentPolicyVersion = String(row.policy_version);
      const currentReason = row.state_reason != null ? String(row.state_reason) : null;
      const currentContentVersion = Number(row.content_version);
      const existingMetadataJson = String(row.metadata_json);

      const pendingMetadata = row.pending_observation_json;
      const hasPendingObservation = typeof pendingMetadata === 'string';
      const observationHash = row.observation_sha256 == null ? null : String(row.observation_sha256);
      const rawInput = parseMetadataJson(hasPendingObservation ? pendingMetadata : existingMetadataJson, row, hasPendingObservation);
      const sourceEntry = options.sourceRegistry?.get(String(row.source_id));
      const sourcePolicy = options.sourceRegistry
        ? evaluateSourcePolicy(sourceEntry ?? null, nowIso)
        : null;

      const isAlreadyClassifiedSamePolicy =
        currentPolicyVersion === options.policyVersion &&
        currentState !== 'observed' &&
        currentState !== 'fetched' &&
        currentState !== 'candidate';

      const eventExpiredAtNow =
        rawInput.event?.ends_at != null &&
        Number.isFinite(nowMs) &&
        (!Number.isFinite(Date.parse(rawInput.event.ends_at)) ||
          Date.parse(rawInput.event.ends_at) <= nowMs);

      const evalNow =
        isAlreadyClassifiedSamePolicy && rawInput.updated_at && !eventExpiredAtNow
          ? rawInput.updated_at
          : nowIso;

      const classified = options.classifyFn
        ? options.classifyFn(rawInput, options.policyVersion, nowIso, row)
        : classifyCandidate(rawInput, options.policyVersion, evalNow, {
            sourcePolicy,
            contentVersion: currentContentVersion
          });

      const nextReason = classified.reasons.join(';');
      const nextMetadataJson = JSON.stringify(classified.resource);

      const exactMatch = sha256Hex(existingMetadataJson) === sha256Hex(nextMetadataJson);
      const semanticMatch =
        exactMatch ||
        (isAlreadyClassifiedSamePolicy &&
          stableJsonIgnoringUpdatedAt(existingMetadataJson) !== null &&
          stableJsonIgnoringUpdatedAt(existingMetadataJson) ===
            stableJsonIgnoringUpdatedAt(classified.resource));

      const isIdentical =
        currentPolicyVersion === options.policyVersion &&
        currentState === classified.state &&
        currentReason === nextReason &&
        semanticMatch;

      const stillPublished = (currentState === 'published' || currentState === 'updated') && classified.state === 'qualified';
      if (isIdentical || (currentPolicyVersion === options.policyVersion && stillPublished && currentReason === nextReason && semanticMatch)) {
        if (hasPendingObservation) {
          await db.execute(
            'UPDATE lake_candidates SET pending_observation_json = NULL WHERE id = ? AND observation_sha256 IS ?',
            [id, observationHash]
          );
        }
        unchanged += 1;
        continue;
      }

      const previouslyPublished = row.first_published_at !== null && row.first_published_at !== undefined;
      const alreadyDecided = !['fetched', 'observed', 'candidate'].includes(currentState);
      const contentVersion = alreadyDecided ? currentContentVersion + 1 : currentContentVersion;
      classified.resource.content_version = contentVersion;
      if (previouslyPublished) classified.resource.updated_at = nowIso;
      let intent: { action: IntentAction; payload: unknown } | null = null;
      if (classified.state === 'qualified') {
        intent = {
          action: previouslyPublished ? 'update' : 'publish',
          payload: classified.resource
        };
      } else if (previouslyPublished) {
        const action = eventExpiredAtNow || classified.resource.access.class === 'expired' ? 'expire' : 'withdraw';
        intent = {
          action,
          payload: {
            stable_id: classified.resource.stable_id,
            slug: classified.resource.slug,
            title: classified.resource.title,
            reason: action === 'expire' ? 'expired' : 'withdrawn',
            at: nowIso
          }
        };
      }

      const decRes = await applyRefinementDecision(db, {
        candidateId: id,
        stableId: String(row.stable_id),
        fromState: currentState,
        toState: classified.state,
        expectedState: currentState,
        expectedPolicyVersion: currentPolicyVersion,
        expectedObservationSha256: observationHash,
        lastVerifiedAt: classified.resource.verification.last_verified_at || undefined,
        policyVersion: options.policyVersion,
        contentVersion,
        reason: nextReason,
        decidedAt: nowIso,
        runId: options.runId ?? null,
        accessClass: classified.resource.access.class,
        licenseSpdx: classified.resource.license.spdx,
        licenseEvidenceUrl: classified.resource.license.evidence_url,
        freeAccessEvidenceUrl: classified.resource.access.evidence_url,
        metadataJson: JSON.stringify(classified.resource),
        intent
      });

      if (decRes.conflict) {
        conflicts += 1;
      } else if (decRes.updated) {
        updated += 1;
        decisionsEmitted += 1;
        if (decRes.intentKey) {
          intentsStaged += 1;
        }
      }
    }

    await setCursor(db, cursorKey, String(lastCursorId), nowIso);
  }

  return {
    policyVersion: options.policyVersion,
    processed,
    updated,
    unchanged,
    conflicts,
    decisionsEmitted,
    intentsStaged,
    batchesRun,
    lastCursorId
  };
}
