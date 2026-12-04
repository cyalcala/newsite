import { createRequire } from 'node:module';
import { evaluateSourcePolicy } from '../adapters/types.ts';
import type { LakeDb } from '../lake/db.ts';
import { acquireLease, releaseLease } from '../lake/repository.ts';
import { sha256Hex } from '../shared/hash.ts';
import { redactToString } from '../shared/redact.ts';
import type {
  IntentAction,
  LakePublicationIntentRow,
  PipelineStatus,
  Resource,
  SourceEntry
} from '../shared/types.ts';
import type { CatalogDb, CatalogSqlStatement } from './catalog-db.ts';

const require = createRequire(import.meta.url);
const { isPublicEligible } = require('../shared/eligibility.cjs') as {
  isPublicEligible: (resource: unknown, now?: Date | string) => boolean;
};

export const GATEWAY_AUTHORITY = 'river:publish:gateway:v1' as const;
export const RECONCILE_CHUNK_SIZE = 90;
export const DEFAULT_MAX_BATCH_INTENTS = 250;
export const DEFAULT_MAX_DAILY_WRITES = 5000;

export interface PublishGatewayOptions {
  authority: typeof GATEWAY_AUTHORITY;
  publishEnabled?: boolean;
  dryRun?: boolean;
  now?: Date | string;
  maxIntents?: number;
  maxDailyWrites?: number;
  leaseTtlSeconds?: number;
  pipelineStatusOverride?: PipelineStatus;
  extraSecrets?: readonly string[];
  sourceRegistry?: ReadonlyMap<string, SourceEntry>;
  validateResource?: (resource: unknown) => boolean;
}

export interface ReconcileResult {
  checked: number;
  confirmed: number;
  requeued: number;
}

export interface PublishGatewayResult {
  status: 'ok' | 'paused' | 'skipped_not_configured' | 'dry_run' | 'no_changes' | 'lock_held';
  catalogVersion: number;
  reconciled: ReconcileResult;
  planned: number;
  confirmed: number;
  blocked: number;
  uncertain: number;
  heldNotices: string[];
  batchWriteCount: number;
}

interface ParsedIntent {
  row: LakePublicationIntentRow;
  payload: Record<string, unknown>;
}

function toIso(now?: Date | string): string {
  if (typeof now === 'string') return now;
  if (now instanceof Date) return now.toISOString();
  return new Date().toISOString();
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function assertBudgetInteger(
  value: number | undefined,
  name: string,
  min: number,
  max: number
): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(
      `Invalid publication budget: ${name} must be an integer in ${min}..${max}`
    );
  }
}

function validatePublicationBudget(options: PublishGatewayOptions): void {
  assertBudgetInteger(options.maxIntents, 'maxIntents', 1, 500);
  assertBudgetInteger(options.maxDailyWrites, 'maxDailyWrites', 1, 100000);
  assertBudgetInteger(options.leaseTtlSeconds, 'leaseTtlSeconds', 30, 3600);
}

async function ensureValidCatalogVersion(catalogDb: CatalogDb): Promise<{
  catalogVersion: number;
  paused: boolean;
  lastSuccessAt: string | null;
}> {
  const res = await catalogDb.executeRead(
    'SELECT catalog_version, paused, last_success_at FROM catalog_meta WHERE id = 1'
  );
  if (res.rows.length === 0) {
    return { catalogVersion: 0, paused: false, lastSuccessAt: null };
  }
  const row = res.rows[0];
  return {
    catalogVersion: Number(row.catalog_version ?? 0),
    paused: Number(row.paused ?? 0) === 1,
    lastSuccessAt:
      row.last_success_at !== null && row.last_success_at !== undefined
        ? String(row.last_success_at)
        : null
  };
}

export async function setCatalogPaused(
  catalogDb: CatalogDb,
  authority: typeof GATEWAY_AUTHORITY,
  paused: boolean,
  nowIso: string = new Date().toISOString()
): Promise<void> {
  if (authority !== GATEWAY_AUTHORITY) {
    throw new Error('Unauthorized caller: setCatalogPaused requires GATEWAY_AUTHORITY');
  }
  await catalogDb.execute(
    `INSERT INTO catalog_meta (
      id, catalog_version, pipeline_status, paused, last_success_at, last_attempt_at, generated_at, counts_json, updated_at
    ) VALUES (1, 0, ?, ?, NULL, ?, ?, NULL, ?)
    ON CONFLICT(id) DO UPDATE SET
      paused = excluded.paused,
      pipeline_status = CASE WHEN excluded.paused = 1 THEN 'paused' ELSE 'ok' END,
      updated_at = excluded.updated_at`,
    [paused ? 'paused' : 'ok', paused ? 1 : 0, nowIso, nowIso, nowIso]
  );
}

export async function reconcileUncertainIntents(
  lakeDb: LakeDb,
  catalogDb: CatalogDb,
  nowIso: string = new Date().toISOString()
): Promise<ReconcileResult> {
  const res = await lakeDb.executeRead(
    `SELECT intent_key, stable_id, candidate_id, action, content_version
     FROM lake_publication_intents
     WHERE state IN ('uncertain', 'sent')
     ORDER BY staged_at ASC, intent_key ASC`
  );
  if (res.rows.length === 0) {
    return { checked: 0, confirmed: 0, requeued: 0 };
  }

  const keys = res.rows.map((r) => String(r.intent_key));
  const receiptMap = new Map<string, { catalogVersion: number; receivedAt: string }>();

  for (const chunk of chunkArray(keys, RECONCILE_CHUNK_SIZE)) {
    const placeholders = chunk.map(() => '?').join(', ');
    const found = await catalogDb.executeRead(
      `SELECT intent_key, catalog_version, received_at
       FROM catalog_receipts
       WHERE intent_key IN (${placeholders})`,
      chunk
    );
    for (const row of found.rows) {
      receiptMap.set(String(row.intent_key), {
        catalogVersion: Number(row.catalog_version),
        receivedAt: String(row.received_at)
      });
    }
  }

  let confirmed = 0;
  let requeued = 0;

  for (const row of res.rows) {
    const intentKey = String(row.intent_key);
    const candidateId = Number(row.candidate_id);
    const action = String(row.action) as IntentAction;
    const receipt = receiptMap.get(intentKey);

    if (receipt) {
      await lakeDb.transaction(async (tx) => {
        await tx.execute(
          `UPDATE lake_publication_intents
           SET state = 'confirmed', confirmed_at = ?, catalog_version = ?, last_error_redacted = NULL
           WHERE intent_key = ?`,
          [receipt.receivedAt || nowIso, receipt.catalogVersion, intentKey]
        );
        const nextCandState =
          action === 'publish'
            ? 'published'
            : action === 'update'
              ? 'updated'
              : action === 'withdraw'
                ? 'withdrawn'
                : 'expired';
        await tx.execute(
          `UPDATE lake_candidates
           SET state = ?,
               first_published_at = CASE
                 WHEN first_published_at IS NULL AND ? IN ('publish', 'update') THEN ?
                 ELSE first_published_at
               END
           WHERE id = ?`,
          [nextCandState, action, receipt.receivedAt || nowIso, candidateId]
        );
      });
      confirmed += 1;
    } else {
      await lakeDb.execute(
        `UPDATE lake_publication_intents
         SET state = 'staged'
         WHERE intent_key = ? AND state IN ('uncertain', 'sent')`,
        [intentKey]
      );
      requeued += 1;
    }
  }

  return { checked: res.rows.length, confirmed, requeued };
}

export async function publishResources(
  lakeDb: LakeDb | null,
  catalogDb: CatalogDb | null,
  options: PublishGatewayOptions
): Promise<PublishGatewayResult> {
  // Fail-closed authority verification MUST run before any I/O or logging.
  if (!options || options.authority !== GATEWAY_AUTHORITY) {
    throw new Error('Unauthorized publication attempt: missing GATEWAY_AUTHORITY');
  }

  validatePublicationBudget(options);

  if (!lakeDb || !catalogDb || options.dryRun || options.publishEnabled === false || process.env.RIVER_PUBLISH_ENABLED === 'false') {
    return publishUnderLease(lakeDb, catalogDb, options);
  }

  const holder = crypto.randomUUID();
  const lease = await acquireLease(
    lakeDb,
    'catalog-publication',
    holder,
    options.leaseTtlSeconds ?? 300
  );
  if (!lease.acquired || lease.fencingToken === null) {
    return {
      status: 'lock_held', catalogVersion: (await ensureValidCatalogVersion(catalogDb)).catalogVersion,
      reconciled: { checked: 0, confirmed: 0, requeued: 0 },
      planned: 0, confirmed: 0, blocked: 0, uncertain: 0, heldNotices: [], batchWriteCount: 0
    };
  }
  try {
    return await publishUnderLease(lakeDb, catalogDb, options);
  } finally {
    await releaseLease(lakeDb, 'catalog-publication', holder, lease.fencingToken);
  }
}

async function publishUnderLease(
  lakeDb: LakeDb | null,
  catalogDb: CatalogDb | null,
  options: PublishGatewayOptions
): Promise<PublishGatewayResult> {
  const nowIso = toIso(options.now);
  const dryRun = options.dryRun === true;
  const maxIntents = options.maxIntents ?? DEFAULT_MAX_BATCH_INTENTS;
  const maxDailyWrites = options.maxDailyWrites ?? DEFAULT_MAX_DAILY_WRITES;

  if (options.publishEnabled === false || process.env.RIVER_PUBLISH_ENABLED === 'false') {
    const meta = catalogDb
      ? await ensureValidCatalogVersion(catalogDb)
      : { catalogVersion: 0, paused: true, lastSuccessAt: null };
    return {
      status: 'paused',
      catalogVersion: meta.catalogVersion,
      reconciled: { checked: 0, confirmed: 0, requeued: 0 },
      planned: 0,
      confirmed: 0,
      blocked: 0,
      uncertain: 0,
      heldNotices: ['Publication disabled by RIVER_PUBLISH_ENABLED=false kill switch.'],
      batchWriteCount: 0
    };
  }

  if (!lakeDb || !catalogDb) {
    return {
      status: 'skipped_not_configured',
      catalogVersion: 0,
      reconciled: { checked: 0, confirmed: 0, requeued: 0 },
      planned: 0,
      confirmed: 0,
      blocked: 0,
      uncertain: 0,
      heldNotices: ['Lake or catalog database is not configured.'],
      batchWriteCount: 0
    };
  }

  const meta = await ensureValidCatalogVersion(catalogDb);
  if (meta.paused) {
    return {
      status: 'paused',
      catalogVersion: meta.catalogVersion,
      reconciled: { checked: 0, confirmed: 0, requeued: 0 },
      planned: 0,
      confirmed: 0,
      blocked: 0,
      uncertain: 0,
      heldNotices: ['Catalog publication is currently paused in catalog_meta.'],
      batchWriteCount: 0
    };
  }

  const reconciled = dryRun
    ? { checked: 0, confirmed: 0, requeued: 0 }
    : await reconcileUncertainIntents(lakeDb, catalogDb, nowIso);

  const stagedRes = await lakeDb.executeRead(
    `SELECT i.*, c.state AS candidate_state, c.source_id AS candidate_source_id,
            c.content_version AS candidate_version, c.first_published_at AS candidate_first_published_at,
            c.pending_observation_json AS candidate_pending_observation
     FROM lake_publication_intents i JOIN lake_candidates c ON c.id = i.candidate_id
     WHERE i.state = 'staged'
     ORDER BY i.staged_at ASC, i.intent_key ASC
     LIMIT ?`,
    [maxIntents]
  );

  const heldRes = await lakeDb.executeRead(
    `SELECT COUNT(*) AS cnt FROM lake_candidates WHERE state = 'held'`
  );
  const heldCount = Number(heldRes.rows[0]?.cnt ?? 0);
  const heldNotices: string[] = [];
  if (heldCount > 0) {
    heldNotices.push(`${heldCount} candidate(s) remain held pending stronger access/license evidence.`);
  }

  if (stagedRes.rows.length === 0) {
    if (!dryRun) {
      await catalogDb.execute(
        `INSERT INTO catalog_meta (
          id, catalog_version, pipeline_status, paused, last_success_at, last_attempt_at, generated_at, counts_json, updated_at
        ) VALUES (1, ?, ?, 0, ?, ?, ?, NULL, ?)
        ON CONFLICT(id) DO UPDATE SET
          pipeline_status = excluded.pipeline_status,
          last_attempt_at = excluded.last_attempt_at,
          updated_at = excluded.updated_at`,
        [
          meta.catalogVersion,
          options.pipelineStatusOverride ?? 'ok',
          meta.lastSuccessAt,
          nowIso,
          nowIso,
          nowIso
        ]
      );
    }
    return {
      status: 'no_changes',
      catalogVersion: meta.catalogVersion,
      reconciled,
      planned: 0,
      confirmed: 0,
      blocked: 0,
      uncertain: 0,
      heldNotices,
      batchWriteCount: 0
    };
  }

  // Load existing suppressions in <=90 param chunks to prevent stale resurrection.
  const stableIds = Array.from(new Set(stagedRes.rows.map((r) => String(r.stable_id))));
  const suppressedSet = new Set<string>();
  for (const chunk of chunkArray(stableIds, RECONCILE_CHUNK_SIZE)) {
    const placeholders = chunk.map(() => '?').join(', ');
    const supRes = await catalogDb.executeRead(
      `SELECT stable_id FROM catalog_suppressions WHERE stable_id IN (${placeholders})`,
      chunk
    );
    for (const s of supRes.rows) {
      suppressedSet.add(String(s.stable_id));
    }
  }

  const withdrawnInRun = new Set(
    stagedRes.rows
      .filter((r) => String(r.action) === 'withdraw')
      .map((r) => String(r.stable_id))
  );

  const actionable: ParsedIntent[] = [];
  let blocked = 0;

  for (const rawRow of stagedRes.rows) {
    const row = rawRow as unknown as LakePublicationIntentRow;
    let payload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(String(row.payload_json));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
          parsed.stable_id !== row.stable_id || sha256Hex(String(row.payload_json)) !== row.payload_sha256) {
        throw new Error('Publication payload does not match intent');
      }
      payload = parsed;
    } catch {
      blocked += 1;
      if (!dryRun) {
        await lakeDb.execute(
          `UPDATE lake_publication_intents
           SET state = 'blocked', last_error_redacted = 'Invalid payload_json'
           WHERE intent_key = ?`,
          [row.intent_key]
        );
      }
      continue;
    }

    if (row.action === 'publish' || row.action === 'update') {
      const sourceId = String(rawRow.candidate_source_id);
      const source = options.sourceRegistry?.get(sourceId) ?? null;
      const eligible = isPublicEligible(payload, nowIso);
      const sourceAllowed = source && evaluateSourcePolicy(source, nowIso).publicationAllowed &&
        eligible && source.allowed_hosts.includes(new URL(String(payload.canonical_url)).hostname);
      if (rawRow.candidate_state !== 'qualified' || rawRow.candidate_pending_observation !== null ||
          Number(rawRow.candidate_version) !== Number(row.content_version) || payload.source_id !== sourceId ||
          !sourceAllowed || suppressedSet.has(row.stable_id) || withdrawnInRun.has(row.stable_id) ||
          !eligible || !options.validateResource?.(payload)) {
        blocked += 1;
        if (!dryRun) {
          await lakeDb.execute(
            `UPDATE lake_publication_intents
             SET state = 'blocked', last_error_redacted = ?
             WHERE intent_key = ?`,
            [
              suppressedSet.has(row.stable_id)
                ? 'Blocked by catalog_suppressions anti-resurrection guard'
                : withdrawnInRun.has(row.stable_id)
                  ? 'Blocked by a withdrawal in the same publication run'
                  : 'Blocked by source, candidate, or eligibility gate',
              row.intent_key
            ]
          );
        }
        continue;
      }
    }

    if (row.action === 'publish' || row.action === 'update') {
      payload.first_published_at = rawRow.candidate_first_published_at || nowIso;
      payload.updated_at = nowIso;
    }

    actionable.push({ row, payload });
  }

  if (actionable.length === 0) {
    return {
      status: dryRun ? 'dry_run' : 'no_changes',
      catalogVersion: meta.catalogVersion,
      reconciled,
      planned: 0,
      confirmed: 0,
      blocked,
      uncertain: 0,
      heldNotices,
      batchWriteCount: 0
    };
  }

  // Enforce conservative daily/run write budget (approx 3 statements per intent + 1 meta write).
  const estimatedWrites = actionable.length * 3 + 1;
  if (estimatedWrites > maxDailyWrites) {
    throw new Error(
      `Publication write budget exceeded (${estimatedWrites} > maxDailyWrites ${maxDailyWrites}); split batch or raise limit.`
    );
  }

  const nextCatalogVersion = meta.catalogVersion + 1;

  if (dryRun) {
    return {
      status: 'dry_run',
      catalogVersion: meta.catalogVersion,
      reconciled,
      planned: actionable.length,
      confirmed: 0,
      blocked,
      uncertain: 0,
      heldNotices,
      batchWriteCount: 0
    };
  }

  // Mark intents as 'sent' before executing D1 atomic batch so crashes leave explicit 'sent'/'uncertain' audit state.
  for (const item of actionable) {
    await lakeDb.execute(
      `UPDATE lake_publication_intents
       SET state = 'sent', attempts = attempts + 1, sent_at = ?
       WHERE intent_key = ?`,
      [nowIso, item.row.intent_key]
    );
  }

  const batchStmts: CatalogSqlStatement[] = [];

  for (const item of actionable) {
    const { row, payload } = item;
    const changeAction =
      row.action === 'publish'
        ? 'published'
        : row.action === 'update'
          ? 'updated'
          : row.action === 'withdraw'
            ? 'withdrawn'
            : 'expired';

    batchStmts.push({
      sql: `INSERT OR IGNORE INTO catalog_receipts (
        intent_key, stable_id, action, content_version, payload_sha256, catalog_version, received_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        row.intent_key,
        row.stable_id,
        row.action,
        Number(row.content_version),
        row.payload_sha256,
        nextCatalogVersion,
        nowIso
      ]
    });

    if (row.action === 'publish' || row.action === 'update') {
      const resource = payload as unknown as Resource;
      const firstPublishedAt = resource.first_published_at || nowIso;
      const updatedAt = resource.updated_at || nowIso;
      const lastVerifiedAt = resource.verification.last_verified_at;
      const normalizedResource: Resource = {
        ...resource,
        first_published_at: firstPublishedAt,
        updated_at: updatedAt,
        status: 'active',
        suppressed: false,
        content_version: Number(row.content_version)
      };

      batchStmts.push({
        sql: `INSERT INTO catalog_resources (
          stable_id, slug, title, summary, canonical_url, source_id, resource_type,
          access_class, skill_level, status, suppressed, content_version, rank_score,
          first_published_at, updated_at, last_verified_at, receipt_intent_key,
          resource_json, unavailable_reason, alternative_stable_id, unavailable_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL)
        ON CONFLICT(stable_id) DO UPDATE SET
          slug = excluded.slug,
          title = excluded.title,
          summary = excluded.summary,
          canonical_url = excluded.canonical_url,
          source_id = excluded.source_id,
          resource_type = excluded.resource_type,
          access_class = excluded.access_class,
          skill_level = excluded.skill_level,
          status = 'active',
          suppressed = 0,
          content_version = excluded.content_version,
          rank_score = excluded.rank_score,
          updated_at = excluded.updated_at,
          last_verified_at = excluded.last_verified_at,
          receipt_intent_key = excluded.receipt_intent_key,
          resource_json = excluded.resource_json,
          unavailable_reason = NULL,
          alternative_stable_id = NULL,
          unavailable_at = NULL
        WHERE excluded.content_version > catalog_resources.content_version
           OR (
             excluded.content_version = catalog_resources.content_version
             AND catalog_resources.status = 'active'
           )`,
        args: [
          normalizedResource.stable_id,
          normalizedResource.slug,
          normalizedResource.title,
          normalizedResource.summary,
          normalizedResource.canonical_url,
          normalizedResource.source_id,
          normalizedResource.resource_type,
          normalizedResource.access.class,
          normalizedResource.skill_level ?? null,
          Number(row.content_version),
          Number(normalizedResource.rank?.score ?? 0),
          firstPublishedAt,
          updatedAt,
          lastVerifiedAt,
          row.intent_key,
          JSON.stringify(normalizedResource)
        ]
      });
    } else {
      const reason = row.action === 'withdraw' ? 'withdrawn' : 'expired';
      const altId =
        typeof payload.alternative_stable_id === 'string' && payload.alternative_stable_id.length > 0
          ? payload.alternative_stable_id
          : null;
      const unavailableAt = typeof payload.at === 'string' ? payload.at : nowIso;

      batchStmts.push({
        sql: `UPDATE catalog_resources
              SET status = ?,
                  suppressed = ?,
                  content_version = MAX(content_version, ?),
                  updated_at = ?,
                  receipt_intent_key = ?,
                  unavailable_reason = ?,
                  alternative_stable_id = ?,
                  unavailable_at = ?
              WHERE stable_id = ?`,
        args: [
          reason,
          reason === 'withdrawn' ? 1 : 0,
          Number(row.content_version),
          nowIso,
          row.intent_key,
          reason,
          altId,
          unavailableAt,
          row.stable_id
        ]
      });

      if (reason === 'withdrawn') {
        batchStmts.push({
          sql: `INSERT OR REPLACE INTO catalog_suppressions (
            stable_id, canonical_url_hash, reason, suppressed_at, receipt_intent_key
          ) VALUES (?, NULL, ?, ?, ?)`,
          args: [row.stable_id, reason, unavailableAt, row.intent_key]
        });
      }
    }

    batchStmts.push({
      sql: `INSERT INTO catalog_changes (
        stable_id, action, at, catalog_version, receipt_intent_key
      ) VALUES (?, ?, ?, ?, ?)`,
      args: [row.stable_id, changeAction, nowIso, nextCatalogVersion, row.intent_key]
    });
  }

  batchStmts.push({
    sql: `INSERT INTO catalog_meta (
      id, catalog_version, pipeline_status, paused, last_success_at, last_attempt_at, generated_at, counts_json, updated_at
    ) VALUES (1, ?, ?, 0, ?, ?, ?, NULL, ?)
    ON CONFLICT(id) DO UPDATE SET
      catalog_version = excluded.catalog_version,
      pipeline_status = excluded.pipeline_status,
      last_success_at = excluded.last_success_at,
      last_attempt_at = excluded.last_attempt_at,
      generated_at = excluded.generated_at,
      updated_at = excluded.updated_at`,
    args: [
      nextCatalogVersion,
      options.pipelineStatusOverride ?? 'ok',
      nowIso,
      nowIso,
      nowIso,
      nowIso
    ]
  });

  try {
    await catalogDb.batch(batchStmts);
  } catch (err) {
    const safeMsg = redactToString(err, options.extraSecrets);
    for (const item of actionable) {
      await lakeDb.execute(
        `UPDATE lake_publication_intents
         SET state = 'uncertain', last_error_redacted = ?
         WHERE intent_key = ? AND state = 'sent'`,
        [safeMsg, item.row.intent_key]
      );
    }
    throw new Error(`Publication batch failed (intents marked uncertain): ${safeMsg}`);
  }

  for (const item of actionable) {
    const { row } = item;
    const nextCandState =
      row.action === 'publish'
        ? 'published'
        : row.action === 'update'
          ? 'updated'
          : row.action === 'withdraw'
            ? 'withdrawn'
            : 'expired';

    await lakeDb.transaction(async (tx) => {
      await tx.execute(
        `UPDATE lake_publication_intents
         SET state = 'confirmed', confirmed_at = ?, catalog_version = ?, last_error_redacted = NULL
         WHERE intent_key = ?`,
        [nowIso, nextCatalogVersion, row.intent_key]
      );
      await tx.execute(
        `UPDATE lake_candidates
         SET state = ?,
             first_published_at = CASE
               WHEN first_published_at IS NULL AND ? IN ('publish', 'update') THEN ?
               ELSE first_published_at
             END
         WHERE id = ?`,
        [nextCandState, row.action, nowIso, Number(row.candidate_id)]
      );
    });
  }

  return {
    status: 'ok',
    catalogVersion: nextCatalogVersion,
    reconciled,
    planned: actionable.length,
    confirmed: actionable.length,
    blocked,
    uncertain: 0,
    heldNotices,
    batchWriteCount: batchStmts.length
  };
}
