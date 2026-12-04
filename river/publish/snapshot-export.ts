import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { LakeDb } from '../lake/db.ts';
import { inspectLakeState } from '../lake/state.ts';
import { sha256Hex } from '../shared/hash.ts';
import type {
  CatalogChange,
  CatalogSnapshot,
  CatalogVersionInfo,
  PipelineStatus,
  Resource,
  SnapshotCounts,
  UnavailableEntry
} from '../shared/types.ts';
import type { CatalogDb } from './catalog-db.ts';

const require = createRequire(import.meta.url);
const { isPublicEligible } = require('../shared/eligibility.cjs') as {
  isPublicEligible: (resource: unknown, now?: Date | string) => boolean;
};
const { loadSchemas, validateAgainstSchema } = require('../../scripts/validate-freebies.cjs') as {
  loadSchemas: (schemasDir: string) => {
    index: { byFile: Map<string, { schema: unknown; dir: string }> };
    issues: string[];
  };
  validateAgainstSchema: (
    value: unknown,
    schema: unknown,
    schemaIndex: unknown,
    loc?: string,
    currentSchemaDir?: string
  ) => string[];
};

export interface ExportSnapshotOptions {
  outDir: string;
  schemasDir: string;
  now?: Date | string;
  maxChanges?: number;
}

export interface ExportSnapshotResult {
  snapshot: CatalogSnapshot;
  versionInfo: CatalogVersionInfo;
  snapshotPath: string;
  versionPath: string;
  snapshotSha256: string;
}

export function createResourceSchemaCheck(schemasDir: string): (resource: unknown) => boolean {
  const { index, issues } = loadSchemas(schemasDir);
  const entry = index.byFile.get('resource.schema.json');
  if (!entry || issues.length) throw new Error('Cannot load the publication resource schema');
  return (resource) => validateAgainstSchema(resource, entry.schema, index, 'resource', entry.dir).length === 0;
}

function writeFileAtomic(targetPath: string, content: string): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

export async function exportCatalogSnapshot(
  catalogDb: CatalogDb,
  lakeDb: LakeDb | null,
  options: ExportSnapshotOptions
): Promise<ExportSnapshotResult> {
  const generatedAt =
    typeof options.now === 'string'
      ? options.now
      : options.now instanceof Date
        ? options.now.toISOString()
        : new Date().toISOString();

  const metaRes = await catalogDb.executeRead(
    'SELECT catalog_version, pipeline_status, paused, last_success_at, last_attempt_at FROM catalog_meta WHERE id = 1'
  );
  const metaRow = metaRes.rows[0];
  const catalogVersion = metaRow ? Number(metaRow.catalog_version ?? 0) : 0;
  if (!Number.isInteger(catalogVersion) || catalogVersion < 1) {
    throw new Error('No confirmed catalog publication to export (LKG preserved)');
  }
  const paused = metaRow ? Number(metaRow.paused ?? 0) === 1 : false;
  const pipelineStatus: PipelineStatus = paused
    ? 'paused'
    : ((metaRow?.pipeline_status ? String(metaRow.pipeline_status) : 'ok') as PipelineStatus);
  const lastSuccessAt =
    metaRow?.last_success_at !== null && metaRow?.last_success_at !== undefined
      ? String(metaRow.last_success_at)
      : null;
  const lastAttemptAt =
    metaRow?.last_attempt_at !== null && metaRow?.last_attempt_at !== undefined
      ? String(metaRow.last_attempt_at)
      : null;

  const resRows = await catalogDb.executeRead(
    `SELECT stable_id, slug, title, status, suppressed, resource_json,
            unavailable_reason, alternative_stable_id, unavailable_at, updated_at
     FROM catalog_resources
     ORDER BY rank_score DESC, updated_at DESC, stable_id ASC`
  );

  const resources: Resource[] = [];
  const unavailable: UnavailableEntry[] = [];

  for (const row of resRows.rows) {
    const status = String(row.status);
    const suppressed = Number(row.suppressed ?? 0) === 1;
    if (status === 'active' && !suppressed) {
      let parsed: Resource | null = null;
      try {
        parsed = JSON.parse(String(row.resource_json)) as Resource;
      } catch {
        parsed = null;
      }
      if (parsed && isPublicEligible(parsed, generatedAt)) {
        resources.push(parsed);
      }
    } else if (status === 'withdrawn' || status === 'expired') {
      const reason =
        row.unavailable_reason === 'expired' || status === 'expired' ? 'expired' : 'withdrawn';
      unavailable.push({
        stable_id: String(row.stable_id),
        slug: String(row.slug),
        title: String(row.title),
        reason,
        alternative_stable_id:
          row.alternative_stable_id !== null && row.alternative_stable_id !== undefined
            ? String(row.alternative_stable_id)
            : null,
        at:
          row.unavailable_at !== null && row.unavailable_at !== undefined
            ? String(row.unavailable_at)
            : String(row.updated_at)
      });
    }
  }

  const maxChanges = Math.max(1, options.maxChanges ?? 500);
  const changesRes = await catalogDb.executeRead(
    `SELECT stable_id, action, at, catalog_version
     FROM catalog_changes
     WHERE catalog_version >= 1
     ORDER BY catalog_version DESC, id DESC
     LIMIT ?`,
    [maxChanges]
  );

  const changes: CatalogChange[] = changesRes.rows.map((r) => ({
    stable_id: String(r.stable_id),
    action: String(r.action) as CatalogChange['action'],
    at: String(r.at),
    catalog_version: Number(r.catalog_version)
  }));

  const lakeState = lakeDb ? await inspectLakeState(lakeDb, generatedAt) : null;
  const lakeCounts = lakeState?.ok && lakeState.counts ? lakeState.counts : null;
  const receiptCounts = await catalogDb.executeRead('SELECT action, COUNT(*) AS count FROM catalog_receipts GROUP BY action');
  const receiptCount = new Map(receiptCounts.rows.map((row) => [String(row.action), Number(row.count)]));

  const withdrawnCount = unavailable.filter((u) => u.reason === 'withdrawn').length;
  const expiredCount = unavailable.filter((u) => u.reason === 'expired').length;

  const counts: SnapshotCounts = {
    active: resources.length,
    fetched: lakeCounts ? lakeCounts.fetched : null,
    observed: lakeCounts ? lakeCounts.observedTotal : null,
    qualified: lakeCounts ? lakeCounts.qualifiedTotal : null,
    held: lakeCounts ? lakeCounts.held : null,
    quarantined: lakeCounts ? lakeCounts.quarantined : null,
    withdrawn: lakeCounts ? lakeCounts.withdrawn : withdrawnCount,
    expired: lakeCounts ? lakeCounts.expired : expiredCount,
    first_published: receiptCount.get('publish') ?? 0,
    updated: receiptCount.get('update') ?? 0,
    replayed: lakeCounts ? lakeCounts.replayed : null
  };

  const snapshot: CatalogSnapshot = {
    schema_version: '1.0.0',
    catalog_version: catalogVersion,
    generated_at: generatedAt,
    last_success_at: lastSuccessAt,
    last_attempt_at: lastAttemptAt,
    pipeline_status: pipelineStatus,
    counts,
    resources,
    unavailable,
    changes
  };

  const versionInfo: CatalogVersionInfo = {
    catalog_version: catalogVersion,
    generated_at: generatedAt,
    last_success_at: lastSuccessAt,
    pipeline_status: pipelineStatus
  };

  const { index: schemaIndex, issues: schemaLoadIssues } = loadSchemas(options.schemasDir);
  if (schemaLoadIssues.length > 0) {
    throw new Error(`Cannot load snapshot schemas: ${schemaLoadIssues.join('; ')}`);
  }

  const snapSchema = schemaIndex.byFile.get('catalog.snapshot.schema.json');
  const verSchema = schemaIndex.byFile.get('version.schema.json');
  if (!snapSchema || !verSchema) {
    throw new Error('Missing catalog.snapshot.schema.json or version.schema.json');
  }

  const snapErrors = validateAgainstSchema(
    snapshot,
    snapSchema.schema,
    schemaIndex,
    'catalog.snapshot.json',
    snapSchema.dir
  );
  if (snapErrors.length > 0) {
    throw new Error(`Snapshot schema validation failed (LKG preserved): ${snapErrors.slice(0, 5).join('; ')}`);
  }

  const verErrors = validateAgainstSchema(
    versionInfo,
    verSchema.schema,
    schemaIndex,
    'version.json',
    verSchema.dir
  );
  if (verErrors.length > 0) {
    throw new Error(`Version schema validation failed (LKG preserved): ${verErrors.slice(0, 5).join('; ')}`);
  }

  const snapshotJson = `${JSON.stringify(snapshot, null, 2)}\n`;
  const versionJson = `${JSON.stringify(versionInfo, null, 2)}\n`;
  const snapshotSha256 = sha256Hex(snapshotJson);

  await catalogDb.execute(
    `INSERT INTO catalog_snapshot (id, catalog_version, snapshot_json, snapshot_sha256, updated_at)
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       catalog_version = excluded.catalog_version,
       snapshot_json = excluded.snapshot_json,
       snapshot_sha256 = excluded.snapshot_sha256,
       updated_at = excluded.updated_at`,
    [catalogVersion, snapshotJson, snapshotSha256, generatedAt]
  );

  const snapshotPath = path.join(options.outDir, 'catalog.snapshot.json');
  const versionPath = path.join(options.outDir, 'version.json');

  writeFileAtomic(snapshotPath, snapshotJson);
  writeFileAtomic(versionPath, versionJson);

  return {
    snapshot,
    versionInfo,
    snapshotPath,
    versionPath,
    snapshotSha256
  };
}
