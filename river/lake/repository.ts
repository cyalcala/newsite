import { computeIntentKey, sha256Hex } from '../shared/hash.ts';
import { redactToString } from '../shared/redact.ts';
import type {
  CandidateState,
  IntentAction,
  IntentState,
  RunStatus
} from '../shared/types.ts';
import type { LakeDb } from './db.ts';

export function sliceUtf8ToMaxBytes(input: Buffer, maxBytes: number): Buffer {
  if (maxBytes <= 0) return Buffer.alloc(0);
  if (input.length <= maxBytes) return input;
  let end = maxBytes;
  // Back up past UTF-8 continuation bytes (10xxxxxx) so we do not split a multi-byte rune.
  while (end > 0 && (input[end] & 0xc0) === 0x80) {
    end -= 1;
  }
  return input.subarray(0, end);
}

export interface RecordFetchInput {
  sourceId: string;
  fetchUrl: string;
  httpStatus?: number | null;
  fetchedAt?: string;
  etag?: string | null;
  payload: string | Uint8Array;
  maxBytes?: number;
  ttlDays?: number;
}

export interface RecordFetchResult {
  id: number;
  payloadSha256: string;
  upstreamBodySha256: string;
  truncated: boolean;
  bytes: number;
  expiresAt: string;
}

export async function recordFetch(db: LakeDb, input: RecordFetchInput): Promise<RecordFetchResult> {
  const fetchedAt = input.fetchedAt ?? new Date().toISOString();
  const maxBytes = input.maxBytes ?? 65536;
  const ttlDays = input.ttlDays ?? 30;
  const rawBuffer =
    typeof input.payload === 'string'
      ? Buffer.from(input.payload, 'utf8')
      : Buffer.from(input.payload);

  const upstreamBodySha256 = sha256Hex(rawBuffer);
  let truncated = rawBuffer.length > maxBytes;
  const retainedBuffer = truncated ? sliceUtf8ToMaxBytes(rawBuffer, maxBytes) : rawBuffer;
  let retainedPayload = retainedBuffer.toString('utf8');
  let retainedUtf8Bytes: Buffer = Buffer.from(retainedPayload, 'utf8');
  if (retainedUtf8Bytes.length > maxBytes) {
    truncated = true;
    retainedUtf8Bytes = sliceUtf8ToMaxBytes(retainedUtf8Bytes, maxBytes);
    retainedPayload = retainedUtf8Bytes.toString('utf8');
    retainedUtf8Bytes = Buffer.from(retainedPayload, 'utf8');
  }
  const payloadSha256 = sha256Hex(retainedUtf8Bytes);

  const fetchedMs = Date.parse(fetchedAt);
  const baseMs = Number.isFinite(fetchedMs) ? fetchedMs : Date.now();
  const expiresAt = new Date(baseMs + ttlDays * 86_400_000).toISOString();

  const res = await db.execute(
    `INSERT INTO lake_fetches (
      source_id, fetch_url, http_status, fetched_at, etag,
      payload, payload_sha256, upstream_body_sha256, truncated, bytes, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.sourceId,
      input.fetchUrl,
      input.httpStatus ?? null,
      fetchedAt,
      input.etag ?? null,
      retainedPayload,
      payloadSha256,
      upstreamBodySha256,
      truncated ? 1 : 0,
      retainedUtf8Bytes.length,
      expiresAt
    ]
  );

  return {
    id: Number(res.lastInsertRowid ?? 0),
    payloadSha256,
    upstreamBodySha256,
    truncated,
    bytes: retainedUtf8Bytes.length,
    expiresAt
  };
}

export async function pruneExpiredFetches(
  db: LakeDb,
  nowIso: string = new Date().toISOString()
): Promise<number> {
  const res = await db.execute(
    'DELETE FROM lake_fetches WHERE expires_at IS NOT NULL AND expires_at <= ?',
    [nowIso]
  );
  return res.rowsAffected;
}

export interface RecordSightingInput {
  stableId: string;
  canonicalUrl: string;
  canonicalUrlHash: string;
  sourceId: string;
  upstreamId?: string | null;
  title: string;
  summary: string;
  resourceType: string;
  accessClass: string;
  licenseSpdx?: string | null;
  licenseEvidenceUrl?: string | null;
  freeAccessEvidenceUrl?: string | null;
  discoveredAt?: string;
  upstreamUpdatedAt?: string | null;
  verifiedAt?: string;
  seenAt?: string;
  fetchId?: number | null;
  initialState?: CandidateState;
  stateReason?: string | null;
  policyVersion?: string;
  metadataJson: string;
  observationSha256?: string;
}

export interface RecordSightingResult {
  candidateId: number;
  sightingId: number;
  sightingCount: number;
  state: CandidateState;
  contentVersion: number;
}

export async function recordSightingAndCandidate(
  db: LakeDb,
  input: RecordSightingInput
): Promise<RecordSightingResult> {
  const seenAt = input.seenAt ?? new Date().toISOString();
  const discoveredAt = input.discoveredAt ?? seenAt;
  const verifiedAt = input.verifiedAt ?? seenAt;
  const initialState = input.initialState ?? 'observed';
  const policyVersion = input.policyVersion ?? 'policy_v1';

  return db.transaction(async (tx) => {
    await tx.execute(
      `INSERT INTO lake_candidates (
        stable_id, canonical_url, canonical_url_hash, source_id, upstream_id,
        title, summary, resource_type, access_class, license_spdx,
        license_evidence_url, free_access_evidence_url, first_discovered_at,
        upstream_updated_at, last_verified_at, first_published_at,
        sighting_count, last_seen_at, state, state_reason, policy_version,
        content_version, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(stable_id) DO UPDATE SET
        canonical_url = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.canonical_url
          ELSE lake_candidates.canonical_url
        END,
        canonical_url_hash = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.canonical_url_hash
          ELSE lake_candidates.canonical_url_hash
        END,
        upstream_id = COALESCE(excluded.upstream_id, lake_candidates.upstream_id),
        title = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.title
          ELSE lake_candidates.title
        END,
        summary = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.summary
          ELSE lake_candidates.summary
        END,
        resource_type = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.resource_type
          ELSE lake_candidates.resource_type
        END,
        access_class = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.access_class
          ELSE lake_candidates.access_class
        END,
        license_spdx = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.license_spdx
          ELSE lake_candidates.license_spdx
        END,
        license_evidence_url = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN COALESCE(excluded.license_evidence_url, lake_candidates.license_evidence_url)
          ELSE lake_candidates.license_evidence_url
        END,
        free_access_evidence_url = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN COALESCE(excluded.free_access_evidence_url, lake_candidates.free_access_evidence_url)
          ELSE lake_candidates.free_access_evidence_url
        END,
        upstream_updated_at = COALESCE(excluded.upstream_updated_at, lake_candidates.upstream_updated_at),
        last_verified_at = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.last_verified_at
          ELSE lake_candidates.last_verified_at
        END,
        sighting_count = lake_candidates.sighting_count + 1,
        last_seen_at = excluded.last_seen_at,
        metadata_json = CASE
          WHEN lake_candidates.state IN ('fetched', 'observed', 'candidate') THEN excluded.metadata_json
          ELSE lake_candidates.metadata_json
        END`,
      [
        input.stableId,
        input.canonicalUrl,
        input.canonicalUrlHash,
        input.sourceId,
        input.upstreamId ?? null,
        input.title,
        input.summary,
        input.resourceType,
        input.accessClass,
        input.licenseSpdx ?? null,
        input.licenseEvidenceUrl ?? null,
        input.freeAccessEvidenceUrl ?? null,
        discoveredAt,
        input.upstreamUpdatedAt ?? null,
        verifiedAt,
        seenAt,
        initialState,
        input.stateReason ?? null,
        policyVersion,
        input.metadataJson
      ]
    );

    const rowRes = await tx.execute(
      'SELECT id, sighting_count, state, content_version FROM lake_candidates WHERE stable_id = ?',
      [input.stableId]
    );
    const row = rowRes.rows[0];
    if (!row) {
      throw new Error(`Candidate missing immediately after upsert for ${input.stableId}`);
    }
    const candidateId = Number(row.id);

    if (input.observationSha256) {
      await tx.execute(
        `UPDATE lake_candidates SET observation_sha256 = ?,
           pending_observation_json = CASE
             WHEN state IN ('fetched', 'observed', 'candidate') THEN NULL
             ELSE ?
           END
         WHERE id = ? AND source_id = ? AND observation_sha256 IS NOT ?`,
        [input.observationSha256, input.metadataJson, candidateId, input.sourceId, input.observationSha256]
      );
    }

    const sightingRes = await tx.execute(
      `INSERT INTO lake_sightings (candidate_id, fetch_id, source_id, seen_at)
       VALUES (?, ?, ?, ?)`,
      [candidateId, input.fetchId ?? null, input.sourceId, seenAt]
    );

    return {
      candidateId,
      sightingId: Number(sightingRes.lastInsertRowid ?? 0),
      sightingCount: Number(row.sighting_count),
      state: String(row.state) as CandidateState,
      contentVersion: Number(row.content_version)
    };
  });
}

export interface RefinementDecisionInput {
  candidateId: number;
  stableId: string;
  fromState: CandidateState | null;
  toState: CandidateState;
  expectedState?: CandidateState;
  expectedPolicyVersion?: string;
  expectedObservationSha256?: string | null;
  lastVerifiedAt?: string;
  policyVersion: string;
  contentVersion: number;
  reason: string;
  decidedAt?: string;
  runId?: string | null;
  accessClass: string;
  licenseSpdx: string | null;
  licenseEvidenceUrl: string | null;
  freeAccessEvidenceUrl: string | null;
  metadataJson: string;
  intent?: {
    action: IntentAction;
    payload: unknown;
    state?: IntentState;
  } | null;
}

export interface RefinementDecisionResult {
  updated: boolean;
  conflict: boolean;
  intentKey: string | null;
}

export async function applyRefinementDecision(
  db: LakeDb,
  input: RefinementDecisionInput
): Promise<RefinementDecisionResult> {
  const decidedAt = input.decidedAt ?? new Date().toISOString();

  return db.transaction(async (tx) => {
    let updateRes;
    if (input.expectedState !== undefined && input.expectedPolicyVersion !== undefined) {
      updateRes = await tx.execute(
        `UPDATE lake_candidates
         SET state = ?, state_reason = ?, policy_version = ?, content_version = ?,
             access_class = ?, license_spdx = ?, license_evidence_url = ?,
             free_access_evidence_url = ?, metadata_json = ?, last_verified_at = COALESCE(?, last_verified_at),
             pending_observation_json = CASE WHEN ? THEN NULL ELSE pending_observation_json END
         WHERE id = ? AND state = ? AND policy_version = ? AND (NOT ? OR observation_sha256 IS ?)`,
        [
          input.toState,
          input.reason,
          input.policyVersion,
          input.contentVersion,
          input.accessClass,
          input.licenseSpdx,
          input.licenseEvidenceUrl,
          input.freeAccessEvidenceUrl,
          input.metadataJson,
          input.lastVerifiedAt ?? null,
          Number(input.expectedObservationSha256 !== undefined),
          input.candidateId,
          input.expectedState,
          input.expectedPolicyVersion,
          Number(input.expectedObservationSha256 !== undefined),
          input.expectedObservationSha256 ?? null
        ]
      );
    } else {
      updateRes = await tx.execute(
        `UPDATE lake_candidates
         SET state = ?, state_reason = ?, policy_version = ?, content_version = ?,
             access_class = ?, license_spdx = ?, license_evidence_url = ?,
             free_access_evidence_url = ?, metadata_json = ?
         WHERE id = ?`,
        [
          input.toState,
          input.reason,
          input.policyVersion,
          input.contentVersion,
          input.accessClass,
          input.licenseSpdx,
          input.licenseEvidenceUrl,
          input.freeAccessEvidenceUrl,
          input.metadataJson,
          input.candidateId
        ]
      );
    }

    if (updateRes.rowsAffected === 0) {
      return { updated: false, conflict: true, intentKey: null };
    }

    await tx.execute(
      `INSERT INTO lake_decisions (
        candidate_id, from_state, to_state, policy_version, reason, decided_at, run_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        input.candidateId,
        input.fromState,
        input.toState,
        input.policyVersion,
        input.reason,
        decidedAt,
        input.runId ?? null
      ]
    );

    let intentKey: string | null = null;
    if (input.intent) {
      const payloadJson = JSON.stringify(input.intent.payload);
      const payloadSha256 = sha256Hex(payloadJson);
      intentKey = computeIntentKey(
        input.stableId,
        input.contentVersion,
        input.intent.action,
        input.policyVersion
      );
      const intentState = input.intent.state ?? 'staged';

      await tx.execute(
        `INSERT INTO lake_publication_intents (
          intent_key, candidate_id, stable_id, content_version, action,
          payload_json, payload_sha256, state, attempts, last_error_redacted,
          staged_at, sent_at, confirmed_at, catalog_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, NULL, NULL, NULL)
        ON CONFLICT(intent_key) DO UPDATE SET
          payload_json = excluded.payload_json,
          payload_sha256 = excluded.payload_sha256,
          state = CASE
            WHEN lake_publication_intents.state = 'confirmed' THEN 'confirmed'
            ELSE excluded.state
          END`,
        [
          intentKey,
          input.candidateId,
          input.stableId,
          input.contentVersion,
          input.intent.action,
          payloadJson,
          payloadSha256,
          intentState,
          decidedAt
        ]
      );
    }

    return { updated: true, conflict: false, intentKey };
  });
}

export interface AcquireLeaseResult {
  acquired: boolean;
  fencingToken: number | null;
  holder: string;
  expiresAt: string;
}

export async function acquireLease(
  db: LakeDb,
  name: string,
  holder: string,
  ttlSeconds: number,
  nowIso: string = new Date().toISOString()
): Promise<AcquireLeaseResult> {
  const nowMs = Date.parse(nowIso);
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const expiresAt = new Date(safeNowMs + ttlSeconds * 1000).toISOString();

  return db.transaction(async (tx) => {
    const existing = await tx.execute(
      'SELECT holder, fencing_token, expires_at FROM lake_leases WHERE name = ?',
      [name]
    );
    if (existing.rows.length === 0) {
      await tx.execute(
        'INSERT INTO lake_leases (name, holder, fencing_token, expires_at) VALUES (?, ?, 1, ?)',
        [name, holder, expiresAt]
      );
      return { acquired: true, fencingToken: 1, holder, expiresAt };
    }

    const row = existing.rows[0];
    const currentHolder = String(row.holder);
    const currentToken = Number(row.fencing_token);
    const currentExpiresAt = String(row.expires_at);
    const currentExpMs = Date.parse(currentExpiresAt);

    if (currentHolder !== holder && Number.isFinite(currentExpMs) && currentExpMs > safeNowMs) {
      return {
        acquired: false,
        fencingToken: null,
        holder: currentHolder,
        expiresAt: currentExpiresAt
      };
    }

    const nextToken = currentToken + 1;
    await tx.execute(
      'UPDATE lake_leases SET holder = ?, fencing_token = ?, expires_at = ? WHERE name = ?',
      [holder, nextToken, expiresAt, name]
    );
    return { acquired: true, fencingToken: nextToken, holder, expiresAt };
  });
}

export async function releaseLease(
  db: LakeDb,
  name: string,
  holder: string,
  fencingToken: number
): Promise<boolean> {
  const res = await db.execute(
    'DELETE FROM lake_leases WHERE name = ? AND holder = ? AND fencing_token = ?',
    [name, holder, fencingToken]
  );
  return res.rowsAffected > 0;
}

export async function startRun(
  db: LakeDb,
  id: string,
  job: string,
  startedAt: string = new Date().toISOString()
): Promise<void> {
  await db.execute(
    `INSERT INTO lake_runs (id, job, started_at, finished_at, status, stats_json)
     VALUES (?, ?, ?, NULL, 'partial', NULL)`,
    [id, job, startedAt]
  );
}

export async function finishRun(
  db: LakeDb,
  id: string,
  status: RunStatus,
  stats?: unknown,
  finishedAt: string = new Date().toISOString()
): Promise<void> {
  const statsJson = stats !== undefined ? redactToString(stats) : null;
  await db.execute(
    'UPDATE lake_runs SET finished_at = ?, status = ?, stats_json = ? WHERE id = ?',
    [finishedAt, status, statsJson, id]
  );
}

export async function getCursor(
  db: LakeDb,
  cursorKey: string
): Promise<{ value: string; updatedAt: string } | null> {
  const res = await db.executeRead(
    'SELECT cursor_value, updated_at FROM lake_cursors WHERE cursor_key = ?',
    [cursorKey]
  );
  if (res.rows.length === 0) return null;
  return {
    value: String(res.rows[0].cursor_value),
    updatedAt: String(res.rows[0].updated_at)
  };
}

export async function setCursor(
  db: LakeDb,
  cursorKey: string,
  cursorValue: string,
  updatedAt: string = new Date().toISOString()
): Promise<void> {
  await db.execute(
    `INSERT INTO lake_cursors (cursor_key, cursor_value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(cursor_key) DO UPDATE SET
       cursor_value = excluded.cursor_value,
       updated_at = excluded.updated_at`,
    [cursorKey, cursorValue, updatedAt]
  );
}

export interface UpsertSourceInput {
  sourceId: string;
  kind: string;
  endpoint?: string | null;
  collectionAllowed: boolean;
  rateBudgetPerHour: number;
  paused?: boolean;
  updatedAt?: string;
}

export async function upsertSource(db: LakeDb, input: UpsertSourceInput): Promise<void> {
  const updatedAt = input.updatedAt ?? new Date().toISOString();
  await db.execute(
    `INSERT INTO lake_sources (
      source_id, kind, endpoint, collection_allowed, rate_budget_per_hour,
      paused, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_id) DO UPDATE SET
      kind = excluded.kind,
      endpoint = COALESCE(excluded.endpoint, lake_sources.endpoint),
      collection_allowed = excluded.collection_allowed,
      rate_budget_per_hour = excluded.rate_budget_per_hour,
      paused = excluded.paused,
      updated_at = excluded.updated_at`,
    [
      input.sourceId,
      input.kind,
      input.endpoint ?? null,
      input.collectionAllowed ? 1 : 0,
      input.rateBudgetPerHour,
      input.paused ? 1 : 0,
      updatedAt
    ]
  );
}

export interface RecordSourceHealthInput {
  health: string;
  consecutiveFailures: number;
  paused?: boolean;
  etag?: string | null;
  cursorJson?: string | null;
  cursorUpdatedAt?: string | null;
  updatedAt?: string;
}

export async function recordSourceHealth(
  db: LakeDb,
  sourceId: string,
  input: RecordSourceHealthInput
): Promise<void> {
  const updatedAt = input.updatedAt ?? new Date().toISOString();
  await db.execute(
    `UPDATE lake_sources
     SET health = ?,
         consecutive_failures = ?,
         paused = COALESCE(?, paused),
         etag = COALESCE(?, etag),
         cursor_json = COALESCE(?, cursor_json),
         cursor_updated_at = COALESCE(?, cursor_updated_at),
         updated_at = ?
     WHERE source_id = ?`,
    [
      input.health,
      input.consecutiveFailures,
      input.paused === undefined ? null : input.paused ? 1 : 0,
      input.etag === undefined ? null : input.etag,
      input.cursorJson === undefined ? null : input.cursorJson,
      input.cursorUpdatedAt === undefined ? null : input.cursorUpdatedAt,
      updatedAt,
      sourceId
    ]
  );
}
