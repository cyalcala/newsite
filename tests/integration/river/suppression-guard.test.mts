import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openLakeDb } from '../../../river/lake/db.ts';
import { migrateLake } from '../../../river/lake/migrator.ts';
import { applyRefinementDecision, recordSightingAndCandidate } from '../../../river/lake/repository.ts';
import { openCatalogDb } from '../../../river/publish/catalog-db.ts';
import { GATEWAY_AUTHORITY, publishResources } from '../../../river/publish/gateway.ts';
import { migrateCatalogDb } from '../../../river/publish/migrator.ts';
import { createResourceSchemaCheck } from '../../../river/publish/snapshot-export.ts';
import { computeCanonicalUrlHash } from '../../../river/shared/hash.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCHEMAS_DIR = path.join(ROOT, 'docs', 'freebies', 'schemas');
const sourceRegistry = new Map(
  JSON.parse(fs.readFileSync(path.join(ROOT, 'content/freebies/sources.registry.json'), 'utf8')).sources.map(
    (source) => [source.source_id, source]
  )
);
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
          ? {
              stable_id: resource.stable_id,
              slug: resource.slug,
              title: resource.title,
              reason: 'withdrawn',
              at: '2026-11-28T01:00:00Z'
            }
          : resource
    }
  });
}

async function insertResource(catalogDb, stableId, slug, receiptIntentKey, status = 'active') {
  await catalogDb.execute(
    `INSERT INTO catalog_resources (
      stable_id, slug, title, summary, canonical_url, source_id, resource_type,
      access_class, skill_level, status, suppressed, content_version, rank_score,
      first_published_at, updated_at, last_verified_at, receipt_intent_key,
      resource_json, unavailable_reason, alternative_stable_id, unavailable_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 0, ?, ?, ?, ?, '{}', NULL, NULL, NULL)`,
    [
      stableId,
      slug,
      'Test Resource',
      'A test resource',
      `https://github.com/org/${slug}`,
      'github_api',
      'tool',
      'osi_open_source',
      'beginner',
      status,
      '2026-11-28T00:00:00Z',
      '2026-11-28T00:00:00Z',
      '2026-11-28T00:00:00Z',
      receiptIntentKey
    ]
  );
}

async function insertReceipt(catalogDb, intentKey, stableId, action, contentVersion, catalogVersion) {
  await catalogDb.execute(
    `INSERT INTO catalog_receipts (
      intent_key, stable_id, action, content_version, payload_sha256, catalog_version, received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [intentKey, stableId, action, contentVersion, `sha-${intentKey}`, catalogVersion, '2026-11-28T00:00:00Z']
  );
}

test('catalog triggers prevent a suppressed resource from being reactivated', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-suppression-guard-'));
  const catalogDb = await openCatalogDb({ url: path.join(tmpDir, 'catalog.sqlite') });
  try {
    await migrateCatalogDb(catalogDb);

    await insertReceipt(catalogDb, 'intent-x-initial', 'curated:guard-x', 'publish', 1, 1);
    await insertResource(catalogDb, 'curated:guard-x', 'guard-x', 'intent-x-initial');
    await catalogDb.execute(
      `INSERT INTO catalog_suppressions (
        stable_id, canonical_url_hash, reason, suppressed_at, receipt_intent_key
      ) VALUES (?, NULL, 'withdrawn', ?, ?)`,
      ['curated:guard-x', '2026-11-28T01:00:00Z', 'intent-x-initial']
    );

    await insertReceipt(catalogDb, 'intent-x-reactivate', 'curated:guard-x', 'update', 2, 2);
    await assert.rejects(
      () =>
        catalogDb.execute(
          `UPDATE catalog_resources SET status = 'active', receipt_intent_key = ? WHERE stable_id = ?`,
          ['intent-x-reactivate', 'curated:guard-x']
        ),
      /suppressed resource cannot be reactivated/
    );

    await insertReceipt(catalogDb, 'intent-x-withdraw', 'curated:guard-x', 'withdraw', 3, 3);
    await catalogDb.execute(
      `UPDATE catalog_resources SET status = 'withdrawn', receipt_intent_key = ? WHERE stable_id = ?`,
      ['intent-x-withdraw', 'curated:guard-x']
    );
    const withdrawn = await catalogDb.executeRead(
      `SELECT status FROM catalog_resources WHERE stable_id = ?`,
      ['curated:guard-x']
    );
    assert.equal(String(withdrawn.rows[0].status), 'withdrawn');

    await insertReceipt(catalogDb, 'intent-y-initial', 'curated:guard-y', 'publish', 1, 4);
    await insertResource(catalogDb, 'curated:guard-y', 'guard-y', 'intent-y-initial');
    const inserted = await catalogDb.executeRead(
      `SELECT status FROM catalog_resources WHERE stable_id = ?`,
      ['curated:guard-y']
    );
    assert.equal(String(inserted.rows[0].status), 'active');
  } finally {
    await catalogDb.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('gateway blocks a publish when a withdrawal for the same resource lands in the same run', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-suppression-gateway-'));
  const lakeDb = await openLakeDb({ driver: 'node-sqlite', url: path.join(tmpDir, 'lake.sqlite') });
  const catalogDb = await openCatalogDb({ url: path.join(tmpDir, 'catalog.sqlite') });
  const options = { authority: GATEWAY_AUTHORITY, sourceRegistry, validateResource };

  try {
    await migrateLake(lakeDb);
    await migrateCatalogDb(catalogDb);

    const x = makeValidResource({ stable_id: 'curated:guard-x', slug: 'guard-x' });
    const z = makeValidResource({ stable_id: 'curated:guard-z', slug: 'guard-z' });

    await seedQualifiedCandidate(lakeDb, x, 1, 'publish');
    const initial = await publishResources(lakeDb, catalogDb, {
      ...options,
      now: '2026-11-28T01:00:00Z'
    });
    assert.equal(initial.status, 'ok');
    assert.equal(initial.confirmed, 1);

    // Stage a withdraw followed by a higher-versioned publish for X in one run, plus an unrelated publish for Z.
    await seedQualifiedCandidate(lakeDb, x, 2, 'withdraw');
    await seedQualifiedCandidate(lakeDb, x, 3, 'publish');
    await seedQualifiedCandidate(lakeDb, z, 1, 'publish');

    const run = await publishResources(lakeDb, catalogDb, {
      ...options,
      now: '2026-11-28T02:00:00Z'
    });
    assert.equal(run.status, 'ok');
    assert.equal(run.blocked, 1);
    assert.equal(run.confirmed, 2);
    assert.equal(run.catalogVersion, 2);

    const xRow = await catalogDb.executeRead(
      `SELECT status, suppressed, content_version, resource_json FROM catalog_resources WHERE stable_id = ?`,
      ['curated:guard-x']
    );
    assert.equal(String(xRow.rows[0].status), 'withdrawn');
    assert.equal(Number(xRow.rows[0].suppressed), 1);
    assert.equal(Number(xRow.rows[0].content_version), 2);

    const suppression = await catalogDb.executeRead(
      `SELECT stable_id FROM catalog_suppressions WHERE stable_id = ?`,
      ['curated:guard-x']
    );
    assert.equal(suppression.rows.length, 1);

    const zRow = await catalogDb.executeRead(
      `SELECT status FROM catalog_resources WHERE stable_id = ?`,
      ['curated:guard-z']
    );
    assert.equal(String(zRow.rows[0].status), 'active');

    const xPublishIntent = await lakeDb.executeRead(
      `SELECT state, last_error_redacted FROM lake_publication_intents
       WHERE stable_id = ? AND action = 'publish' AND content_version = 3`,
      ['curated:guard-x']
    );
    assert.equal(String(xPublishIntent.rows[0].state), 'blocked');
    assert.match(
      String(xPublishIntent.rows[0].last_error_redacted),
      /Blocked by a withdrawal in the same publication run/
    );

    const metaBefore = await catalogDb.executeRead(`SELECT catalog_version FROM catalog_meta WHERE id = 1`);
    const rerun = await publishResources(lakeDb, catalogDb, {
      ...options,
      now: '2026-11-28T03:00:00Z'
    });
    assert.equal(rerun.status, 'no_changes');
    assert.equal(rerun.catalogVersion, 2);

    const metaAfter = await catalogDb.executeRead(`SELECT catalog_version FROM catalog_meta WHERE id = 1`);
    assert.deepEqual(metaAfter.rows, metaBefore.rows);

    const xAfter = await catalogDb.executeRead(
      `SELECT status, suppressed, content_version, resource_json FROM catalog_resources WHERE stable_id = ?`,
      ['curated:guard-x']
    );
    assert.deepEqual(xAfter.rows, xRow.rows);
  } finally {
    await lakeDb.close();
    await catalogDb.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
