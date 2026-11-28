import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCatalogDb } from '../../../river/publish/catalog-db.ts';
import { migrateCatalogDb } from '../../../river/publish/migrator.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function walkTsJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsJsFiles(full, out);
    else if (entry.isFile() && /\.(?:ts|mts|js|mjs|cjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('contract: zero direct catalog_resources writes outside river/publish/gateway.ts', () => {
  const dirs = [path.join(ROOT, 'river'), path.join(ROOT, 'src')];
  const writeRe = /(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM|REPLACE\s+INTO)\s+catalog_resources\b/i;

  const offenders = [];
  for (const dir of dirs) {
    for (const file of walkTsJsFiles(dir)) {
      const rel = path.relative(ROOT, file).replace(/\\/g, '/');
      if (rel === 'river/publish/gateway.ts') continue;
      const content = fs.readFileSync(file, 'utf8');
      if (writeRe.test(content)) {
        offenders.push(rel);
      }
    }
  }
  assert.deepEqual(offenders, [], `Direct catalog_resources write(s) found outside gateway.ts: ${offenders.join(', ')}`);
});

test('contract: SQL triggers block catalog_resources insert without receipt and keep catalog_receipts append-only', async () => {
  const db = await openCatalogDb({ url: ':memory:' });
  try {
    await migrateCatalogDb(db);

    await assert.rejects(
      () =>
        db.execute(
          `INSERT INTO catalog_resources (
            stable_id, slug, title, summary, canonical_url, source_id, resource_type,
            access_class, skill_level, status, suppressed, content_version, rank_score,
            first_published_at, updated_at, last_verified_at, receipt_intent_key, resource_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, 1, 50, ?, ?, ?, ?, ?)`,
          [
            'curated:bypass-1',
            'bypass-1',
            'Bypass Attempt',
            'Should fail trigger',
            'https://example.org/bypass',
            'src',
            'tool',
            'osi_open_source',
            'beginner',
            '2026-11-28T00:00:00Z',
            '2026-11-28T00:00:00Z',
            '2026-11-28T00:00:00Z',
            'missing-receipt-key',
            '{}'
          ]
        ),
      /gateway receipt required/
    );

    await db.execute(
      `INSERT INTO catalog_receipts (
        intent_key, stable_id, action, content_version, payload_sha256, catalog_version, received_at
      ) VALUES ('k1', 'curated:1', 'publish', 1, 'abc', 1, '2026-11-28T00:00:00Z')`
    );

    await assert.rejects(
      () => db.execute(`UPDATE catalog_receipts SET action = 'withdraw' WHERE intent_key = 'k1'`),
      /append-only/
    );
    await assert.rejects(
      () => db.execute(`DELETE FROM catalog_receipts WHERE intent_key = 'k1'`),
      /append-only/
    );
  } finally {
    await db.close();
  }
});

test('contract: CatalogDb enforces D1 transaction bans and <=100 bound params', async () => {
  const db = await openCatalogDb({ url: ':memory:' });
  try {
    await assert.rejects(() => db.execute('BEGIN TRANSACTION'), /Explicit SQL transaction/);
    await assert.rejects(() => db.execute('COMMIT'), /Explicit SQL transaction/);

    const tooManyArgs = Array.from({ length: 101 }, (_, i) => i);
    const placeholders = tooManyArgs.map(() => '?').join(',');
    await assert.rejects(
      () => db.executeRead(`SELECT ${placeholders}`, tooManyArgs),
      /D1 bound parameter limit exceeded/
    );
  } finally {
    await db.close();
  }
});
