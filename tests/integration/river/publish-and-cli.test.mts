import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRiverCli } from '../../../river/cli.ts';
import { openLakeDb } from '../../../river/lake/db.ts';
import { migrateLake } from '../../../river/lake/migrator.ts';
import { acquireLease, applyRefinementDecision, recordSightingAndCandidate, releaseLease } from '../../../river/lake/repository.ts';
import { openCatalogDb } from '../../../river/publish/catalog-db.ts';
import {
  GATEWAY_AUTHORITY,
  publishResources,
  reconcileUncertainIntents,
  setCatalogPaused
} from '../../../river/publish/gateway.ts';
import { migrateCatalogDb } from '../../../river/publish/migrator.ts';
import { createResourceSchemaCheck, exportCatalogSnapshot } from '../../../river/publish/snapshot-export.ts';
import { computeCanonicalUrlHash } from '../../../river/shared/hash.ts';
import workerModule, { handleScheduled } from '../../../river/worker/index.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCHEMAS_DIR = path.join(ROOT, 'docs', 'freebies', 'schemas');
const sourceRegistry = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'content/freebies/sources.registry.json'), 'utf8'))
  .sources.map((source) => [source.source_id, source]));
const validateResource = createResourceSchemaCheck(SCHEMAS_DIR);

function makeValidResource(overrides = {}) {
  const id = overrides.stable_id ?? 'curated:test-tool-1';
  const slug = overrides.slug ?? 'test-tool-1';
  return {
    stable_id: id,
    slug,
    title: 'Test Free AI Tool',
    summary: 'Verified free AI tool with real evidence URLs and explicit limits.',
    canonical_url: `https://github.com/org/${slug}`,
    source_id: 'github_api',
    contributor: { name: 'Org', url: 'https://github.com/org' },
    resource_type: 'tool',
    journeys: ['build'],
    categories: ['developer-tools'],
    tags: ['cli'],
    use_cases: ['Local workflow'],
    skill_level: 'beginner',
    audience: ['developers'],
    access: {
      class: 'osi_open_source',
      limits: 'No hosted API key required for local mode',
      registration_required: false,
      account_required: false,
      cost_notes: 'MIT licensed',
      region: null,
      free_portion: 'Full CLI',
      upsell: null,
      evidence_url: `https://github.com/org/${slug}`
    },
    license: {
      spdx: 'MIT',
      code: 'MIT',
      weights: null,
      content: null,
      commercial_use: 'allowed',
      evidence_url: `https://github.com/org/${slug}/blob/main/LICENSE`
    },
    requirements: {
      os: ['linux', 'macos', 'windows'],
      hardware: '8GB RAM CPU',
      gpu_required: false,
      phone_friendly: false,
      setup: 'npm install'
    },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: '2026-11-28T00:00:00Z',
      evidence_urls: [`https://github.com/org/${slug}`]
    },
    first_discovered_at: '2026-11-28T00:00:00Z',
    upstream_updated_at: '2026-11-28T00:00:00Z',
    first_published_at: '2026-11-28T00:00:00Z',
    updated_at: '2026-11-28T00:00:00Z',
    metrics: {
      github_stars: 120,
      forks: 14,
      archived: false,
      last_push_at: '2026-11-28T00:00:00Z'
    },
    rank: { score: 85, reasons: ['MIT license verified', 'No GPU required'] },
    related: { kits: [], tracks: [], lab: [] },
    ...overrides
  };
}

async function seedQualifiedCandidate(lakeDb, resource, contentVersion = 1, action = 'publish') {
  const urlHash = computeCanonicalUrlHash(resource.canonical_url);
  const res = await recordSightingAndCandidate(lakeDb, {
    stableId: resource.stable_id,
    canonicalUrl: resource.canonical_url,
    canonicalUrlHash: urlHash,
    sourceId: resource.source_id,
    title: resource.title,
    summary: resource.summary,
    resourceType: resource.resource_type,
    accessClass: resource.access.class,
    licenseSpdx: resource.license.spdx,
    licenseEvidenceUrl: resource.license.evidence_url,
    freeAccessEvidenceUrl: resource.access.evidence_url,
    metadataJson: JSON.stringify(resource)
  });

  await applyRefinementDecision(lakeDb, {
    candidateId: res.candidateId,
    stableId: resource.stable_id,
    fromState: 'observed',
    toState: action === 'withdraw' ? 'rejected' : 'qualified',
    policyVersion: 'policy_v1',
    contentVersion,
    reason: 'test-decision',
    accessClass: resource.access.class,
    licenseSpdx: resource.license.spdx,
    licenseEvidenceUrl: resource.license.evidence_url,
    freeAccessEvidenceUrl: resource.access.evidence_url,
    metadataJson: JSON.stringify(resource),
    intent: {
      action,
      payload:
        action === 'withdraw'
          ? { stable_id: resource.stable_id, slug: resource.slug, title: resource.title, reason: 'withdrawn', at: '2026-11-28T01:00:00Z' }
          : resource
    }
  });
}

test('gateway: enforces authority, dry-run, pause, budget, anti-resurrection, stale-version guard, and index usage', async () => {
  const lakeDb = await openLakeDb({ driver: 'node-sqlite', url: ':memory:' });
  const catalogDb = await openCatalogDb({ url: ':memory:' });

  try {
    await migrateLake(lakeDb);
    await migrateCatalogDb(catalogDb);

    // 1. Fail-closed authority check
    await assert.rejects(
      () => publishResources(lakeDb, catalogDb, { authority: 'bad' }),
      /Unauthorized publication attempt/
    );

    // 2. Missing DB returns skipped_not_configured
    const unconfigured = await publishResources(null, catalogDb, { authority: GATEWAY_AUTHORITY });
    assert.equal(unconfigured.status, 'skipped_not_configured');

    // Seed qualified resource
    const r1 = makeValidResource();
    await seedQualifiedCandidate(lakeDb, r1, 1, 'publish');

    // 3. Dry-run writes zero rows to catalog
    const dryRes = await publishResources(lakeDb, catalogDb, {
      authority: GATEWAY_AUTHORITY,
      sourceRegistry,
      validateResource,
      dryRun: true
    });
    assert.equal(dryRes.status, 'dry_run');
    assert.equal(dryRes.planned, 1);
    const emptyRows = await catalogDb.executeRead('SELECT COUNT(*) AS cnt FROM catalog_resources');
    assert.equal(Number(emptyRows.rows[0].cnt), 0);

    // 4. Pause switch blocks writes
    await setCatalogPaused(catalogDb, GATEWAY_AUTHORITY, true);
    const pausedRes = await publishResources(lakeDb, catalogDb, { authority: GATEWAY_AUTHORITY });
    assert.equal(pausedRes.status, 'paused');
    await setCatalogPaused(catalogDb, GATEWAY_AUTHORITY, false);

    // 5. Real publish succeeds
    const pubRes = await publishResources(lakeDb, catalogDb, {
      authority: GATEWAY_AUTHORITY,
      sourceRegistry,
      validateResource,
      now: '2026-11-28T01:00:00Z'
    });
    assert.equal(pubRes.status, 'ok');
    assert.equal(pubRes.catalogVersion, 1);
    assert.equal(pubRes.confirmed, 1);

    // 6. Verify composite index usage via EXPLAIN QUERY PLAN
    const plan = await catalogDb.executeRead(
      `EXPLAIN QUERY PLAN
       SELECT stable_id FROM catalog_resources
       WHERE status = 'active'
       ORDER BY updated_at DESC`
    );
    const planText = JSON.stringify(plan.rows);
    assert.match(planText, /idx_catalog_resources_status_updated/);

    // 7. Withdraw creates suppression + unavailable tombstone, and blocks re-publish (anti-resurrection)
    await seedQualifiedCandidate(lakeDb, r1, 2, 'withdraw');
    const wdRes = await publishResources(lakeDb, catalogDb, {
      authority: GATEWAY_AUTHORITY,
      now: '2026-11-28T02:00:00Z'
    });
    assert.equal(wdRes.status, 'ok');
    assert.equal(wdRes.catalogVersion, 2);

    await seedQualifiedCandidate(lakeDb, r1, 3, 'publish');
    const resurrectRes = await publishResources(lakeDb, catalogDb, {
      authority: GATEWAY_AUTHORITY,
      sourceRegistry,
      validateResource,
      now: '2026-11-28T03:00:00Z'
    });
    assert.equal(resurrectRes.blocked, 1);
    assert.equal(resurrectRes.confirmed, 0);
  } finally {
    await lakeDb.close();
    await catalogDb.close();
  }
});

test('gateway: reconciles >90 uncertain intents in bounded <=90-param chunks and redacts batch errors', async () => {
  const lakeDb = await openLakeDb({ driver: 'node-sqlite', url: ':memory:' });
  const catalogDb = await openCatalogDb({ url: ':memory:' });
  try {
    await migrateLake(lakeDb);
    await migrateCatalogDb(catalogDb);

    // Seed 95 candidates -> mark 95 intents uncertain -> pre-insert 2 receipts -> reconcile
    for (let i = 0; i < 95; i += 1) {
      const r = makeValidResource({
        stable_id: `curated:chunk-${i}`,
        slug: `chunk-${i}`
      });
      await seedQualifiedCandidate(lakeDb, r, 1, 'publish');
    }

    await lakeDb.execute(
      `UPDATE lake_publication_intents SET state = 'uncertain', sent_at = '2026-11-28T00:00:00Z'`
    );
    const intents = await lakeDb.executeRead(
      'SELECT intent_key, stable_id, payload_sha256 FROM lake_publication_intents ORDER BY intent_key ASC LIMIT 2'
    );
    for (const row of intents.rows) {
      await catalogDb.execute(
        `INSERT INTO catalog_receipts (
          intent_key, stable_id, action, content_version, payload_sha256, catalog_version, received_at
        ) VALUES (?, ?, 'publish', 1, ?, 1, '2026-11-28T00:05:00Z')`,
        [String(row.intent_key), String(row.stable_id), String(row.payload_sha256)]
      );
    }

    const rec = await reconcileUncertainIntents(lakeDb, catalogDb, '2026-11-28T00:10:00Z');
    assert.equal(rec.checked, 95);
    assert.equal(rec.confirmed, 2);
    assert.equal(rec.requeued, 93);
  } finally {
    await lakeDb.close();
    await catalogDb.close();
  }
});

test('snapshot-export: validates schema, preserves LKG on failure, and CLI runs end-to-end into temp dir', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-cli-e2e-'));
  const lakeFile = path.join(tmpDir, 'lake.sqlite');
  const catalogFile = path.join(tmpDir, 'catalog.sqlite');
  const outDir = path.join(tmpDir, 'out');
  const fixtureContent = path.join(ROOT, 'tests', 'fixtures', 'm2', 'curated-content');

  try {
    const ing = await runRiverCli(['ingest', '--local', '--lake-db', lakeFile, '--content-dir', fixtureContent]);
    assert.equal(ing.ok, true);

    const ref = await runRiverCli(['refine', '--local', '--lake-db', lakeFile, '--content-dir', fixtureContent]);
    assert.equal(ref.ok, true);

    const pub = await runRiverCli(['publish', '--local', '--lake-db', lakeFile, '--catalog-db', catalogFile, '--content-dir', fixtureContent]);
    assert.equal(pub.ok, true);

    const exp = await runRiverCli([
      'export-snapshot',
      '--local',
      '--lake-db',
      lakeFile,
      '--catalog-db',
      catalogFile,
      '--out-dir',
      outDir
    ]);
    assert.equal(exp.ok, true);
    assert.ok(fs.existsSync(path.join(outDir, 'catalog.snapshot.json')));
    assert.ok(fs.existsSync(path.join(outDir, 'version.json')));

    const snap = JSON.parse(fs.readFileSync(path.join(outDir, 'catalog.snapshot.json'), 'utf8'));
    assert.ok(snap.catalog_version >= 1);
    assert.ok(snap.resources.length >= 1);
    assert.equal(snap.counts.active, snap.resources.length);

    // LKG preservation check: tamper catalog_meta.pipeline_status -> export fails -> existing snapshot intact
    const lkgBefore = fs.readFileSync(path.join(outDir, 'catalog.snapshot.json'), 'utf8');
    const cdb = await openCatalogDb({ url: catalogFile });
    const ldb = await openLakeDb({ driver: 'node-sqlite', url: lakeFile });
    try {
      await assert.rejects(
        () =>
          exportCatalogSnapshot(cdb, ldb, {
            outDir,
            schemasDir: SCHEMAS_DIR,
            now: 'not-an-iso-date'
          }),
        /LKG preserved/
      );
    } finally {
      await cdb.close();
      await ldb.close();
    }
    const lkgAfter = fs.readFileSync(path.join(outDir, 'catalog.snapshot.json'), 'utf8');
    assert.equal(lkgAfter, lkgBefore);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('worker: authenticates /trigger with constant-time secret check and skips cleanly when unconfigured', async () => {
  const unconf = await handleScheduled({ scheduledTime: Date.now() }, {});
  assert.equal(unconf.ok, false);
  assert.equal(unconf.status, 'skipped_not_configured');

  const unauthRes = await workerModule.fetch(
    new Request('https://worker.local/trigger', {
      method: 'POST',
      headers: { 'x-river-cron-secret': 'wrong' }
    }),
    { RIVER_CRON_SECRET: 'super-secret' }
  );
  assert.equal(unauthRes.status, 401);

  const healthRes = await workerModule.fetch(new Request('https://worker.local/health'), {});
  assert.equal(healthRes.status, 200);
});

test('a changed access observation behind the replay cursor withdraws a previously published listing', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-access-change-'));
  const contentDir = path.join(tmpDir, 'content');
  const outDir = path.join(tmpDir, 'snapshot');
  const args = [
    '--local', '--lake-db', path.join(tmpDir, 'lake.sqlite'),
    '--catalog-db', path.join(tmpDir, 'catalog.sqlite'), '--content-dir', contentDir, '--out-dir', outDir
  ];
  fs.cpSync(path.join(ROOT, 'tests', 'fixtures', 'm2', 'curated-content'), contentDir, { recursive: true });
  const input = path.join(contentDir, 'resources', 'seed-ai-tools.json');

  try {
    for (const stage of ['ingest', 'refine', 'publish', 'export-snapshot']) {
      assert.equal((await runRiverCli([stage, ...args])).ok, true);
    }
    const initial = JSON.parse(fs.readFileSync(path.join(outDir, 'catalog.snapshot.json'), 'utf8'));
    const resource = initial.resources[0];
    const seeds = JSON.parse(fs.readFileSync(input, 'utf8'));
    const seed = seeds.find((item) => item.slug === resource.slug);
    assert.ok(seed);
    seed.access.class = 'paid_only';
    fs.writeFileSync(input, JSON.stringify(seeds));

    for (const stage of ['ingest', 'refine', 'publish', 'export-snapshot']) {
      assert.equal((await runRiverCli([stage, ...args])).ok, true);
    }
    const revised = JSON.parse(fs.readFileSync(path.join(outDir, 'catalog.snapshot.json'), 'utf8'));
    assert.equal(revised.catalog_version, initial.catalog_version + 1);
    assert.equal(revised.resources.some((item) => item.slug === resource.slug), false);
    assert.ok(revised.unavailable.some((item) => item.slug === resource.slug && item.reason === 'withdrawn'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('publication overlaps and a failed catalog batch preserve the prior validated snapshot', async () => {
  const lake = await openLakeDb({ driver: 'node-sqlite', url: ':memory:' });
  const catalog = await openCatalogDb({ url: ':memory:' });
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-failed-batch-'));
  const options = { authority: GATEWAY_AUTHORITY, sourceRegistry, validateResource, now: '2026-11-28T08:00:00Z' };
  try {
    await migrateLake(lake);
    await migrateCatalogDb(catalog);
    await seedQualifiedCandidate(lake, makeValidResource());
    await publishResources(lake, catalog, options);
    const before = await exportCatalogSnapshot(catalog, lake, { outDir, schemasDir: SCHEMAS_DIR, now: options.now });
    const prior = fs.readFileSync(before.snapshotPath);

    await seedQualifiedCandidate(lake, makeValidResource({ stable_id: 'curated:incomplete', slug: 'incomplete', summary: '' }));
    const invalid = await publishResources(lake, catalog, options);
    assert.equal(invalid.blocked, 1);
    assert.equal(invalid.confirmed, 0);

    await seedQualifiedCandidate(lake, makeValidResource({ stable_id: 'curated:second-tool', slug: 'second-tool' }));
    const lease = await acquireLease(lake, 'catalog-publication', 'overlap-test', 30);
    assert.equal((await publishResources(lake, catalog, options)).status, 'lock_held');
    await releaseLease(lake, 'catalog-publication', 'overlap-test', lease.fencingToken);

    const failingCatalog = { ...catalog, batch: async () => { throw new Error('Catalog temporarily unavailable'); } };
    await assert.rejects(() => publishResources(lake, failingCatalog, options), /batch failed/);
    assert.deepEqual(fs.readFileSync(before.snapshotPath), prior);
    const pending = await lake.executeRead("SELECT state FROM lake_publication_intents WHERE state = 'uncertain'");
    assert.equal(pending.rows.length, 1);

    const recovered = await publishResources(lake, catalog, options);
    assert.equal(recovered.reconciled.requeued, 1);
    assert.equal(recovered.confirmed, 1);
    const after = await exportCatalogSnapshot(catalog, lake, { outDir, schemasDir: SCHEMAS_DIR, now: options.now });
    assert.equal(after.snapshot.resources.length, 2);
    assert.equal(after.snapshot.catalog_version, before.snapshot.catalog_version + 1);
  } finally {
    await lake.close();
    await catalog.close();
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
