import test from 'node:test';
import assert from 'node:assert/strict';
import { getRiverConfig, RIVER_CONFIG_BOUNDS } from '../../../river/shared/config.ts';
import { openLakeDb } from '../../../river/lake/db.ts';
import { migrateLake } from '../../../river/lake/migrator.ts';
import { openCatalogDb } from '../../../river/publish/catalog-db.ts';
import { GATEWAY_AUTHORITY, publishResources } from '../../../river/publish/gateway.ts';
import { migrateCatalogDb } from '../../../river/publish/migrator.ts';

interface EnvCase {
  env: string;
  field: 'fetchMaxBytes' | 'fetchTtlDays' | 'leaseTtlSeconds' | 'replayBatchSize';
  min: number;
  max: number;
  fallback: number;
}

const ENV_CASES: EnvCase[] = [
  { env: 'RIVER_FETCH_MAX_BYTES', field: 'fetchMaxBytes', min: 1024, max: 1048576, fallback: 65536 },
  { env: 'RIVER_FETCH_TTL_DAYS', field: 'fetchTtlDays', min: 1, max: 365, fallback: 30 },
  { env: 'RIVER_LEASE_TTL_SECONDS', field: 'leaseTtlSeconds', min: 30, max: 3600, fallback: 300 },
  { env: 'RIVER_REPLAY_BATCH_SIZE', field: 'replayBatchSize', min: 1, max: 1000, fallback: 100 }
];

function withEnv(name: string, value: string | undefined, fn: () => void): void {
  const had = Object.prototype.hasOwnProperty.call(process.env, name);
  const previous = process.env[name];
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
  try {
    fn();
  } finally {
    if (had) {
      process.env[name] = previous;
    } else {
      delete process.env[name];
    }
  }
}

test('RIVER_CONFIG_BOUNDS exposes frozen bounds for all four settings', () => {
  assert.equal(Object.isFrozen(RIVER_CONFIG_BOUNDS), true);
  for (const { env, field, min, max, fallback } of ENV_CASES) {
    const bound = RIVER_CONFIG_BOUNDS[env];
    assert.ok(bound, `missing bounds for ${env}`);
    assert.equal(bound.env, env);
    assert.equal(bound.min, min);
    assert.equal(bound.max, max);
    assert.equal(bound.default, fallback);
    assert.equal(RIVER_CONFIG_BOUNDS[field], bound);
    assert.equal(Object.isFrozen(bound), true);
  }
});

for (const { env, field, min, max, fallback } of ENV_CASES) {
  test(`${env}: unset and empty use the default`, () => {
    withEnv(env, undefined, () => {
      assert.equal(getRiverConfig()[field], fallback);
    });
    withEnv(env, '', () => {
      assert.equal(getRiverConfig()[field], fallback);
    });
  });

  test(`${env}: accepts boundary values ${min} and ${max}`, () => {
    withEnv(env, String(min), () => {
      assert.equal(getRiverConfig()[field], min);
    });
    withEnv(env, String(max), () => {
      assert.equal(getRiverConfig()[field], max);
    });
  });

  test(`${env}: rejects malformed and out-of-range values`, () => {
    const invalid = [
      String(min - 1),
      String(max + 1),
      '12abc',
      '1e3',
      '-5',
      ' 7',
      '0x10'
    ];
    const expected = new RegExp(
      `Invalid River config: ${env} must be an integer in ${min}\\.\\.${max}`
    );
    for (const value of invalid) {
      withEnv(env, value, () => {
        assert.throws(() => getRiverConfig(), expected, `expected ${env}=${JSON.stringify(value)} to throw`);
      });
    }
  });

  test(`${env}: rejects out-of-range overrides using the field name`, () => {
    const expected = new RegExp(
      `Invalid River config: ${field} must be an integer in ${min}\\.\\.${max}`
    );
    for (const value of [min - 1, max + 1, 2.5, NaN, Infinity]) {
      assert.throws(
        () => getRiverConfig({ [field]: value }),
        expected,
        `expected override ${field}=${String(value)} to throw`
      );
    }
    assert.equal(getRiverConfig({ [field]: min })[field], min);
    assert.equal(getRiverConfig({ [field]: max })[field], max);
  });
}

test('gateway: rejects invalid publication budgets before touching the catalog', async () => {
  const lakeDb = await openLakeDb({ driver: 'node-sqlite', url: ':memory:' });
  const catalogDb = await openCatalogDb({ url: ':memory:' });
  try {
    await migrateLake(lakeDb);
    await migrateCatalogDb(catalogDb);

    const badOptions = [
      { maxIntents: NaN },
      { maxIntents: 0 },
      { maxIntents: 501 },
      { maxIntents: 2.5 },
      { maxIntents: Infinity },
      { maxDailyWrites: NaN },
      { maxDailyWrites: 0 },
      { maxDailyWrites: 100001 },
      { leaseTtlSeconds: 10 },
      { leaseTtlSeconds: 4000 }
    ];

    for (const bad of badOptions) {
      await assert.rejects(
        () => publishResources(lakeDb, catalogDb, { authority: GATEWAY_AUTHORITY, ...bad }),
        /Invalid publication budget/,
        `expected ${JSON.stringify(bad)} to be rejected`
      );
    }

    // Validation must run even when databases are not configured (before early returns).
    await assert.rejects(
      () => publishResources(null, null, { authority: GATEWAY_AUTHORITY, maxIntents: NaN }),
      /Invalid publication budget/
    );

    const resources = await catalogDb.executeRead('SELECT COUNT(*) AS cnt FROM catalog_resources');
    const meta = await catalogDb.executeRead('SELECT COUNT(*) AS cnt FROM catalog_meta');
    const receipts = await catalogDb.executeRead('SELECT COUNT(*) AS cnt FROM catalog_receipts');
    assert.equal(Number(resources.rows[0].cnt), 0);
    assert.equal(Number(meta.rows[0].cnt), 0);
    assert.equal(Number(receipts.rows[0].cnt), 0);
  } finally {
    await lakeDb.close();
    await catalogDb.close();
  }
});

test('gateway: leaseTtlSeconds is passed through to the publication lease', async () => {
  const lakeDb = await openLakeDb({ driver: 'node-sqlite', url: ':memory:' });
  const catalogDb = await openCatalogDb({ url: ':memory:' });
  const captured: string[] = [];
  const origTx = lakeDb.transaction.bind(lakeDb);
  (lakeDb as any).transaction = (fn: any) =>
    origTx((tx: any) =>
      fn({
        ...tx,
        execute: (sql: string, params?: unknown[]) => {
          if (/INSERT INTO lake_leases/.test(sql) && params) captured.push(String(params[2]));
          return tx.execute(sql, params);
        }
      })
    );
  try {
    await migrateLake(lakeDb);
    await migrateCatalogDb(catalogDb);
    const before = Date.now();
    await publishResources(lakeDb, catalogDb, { authority: GATEWAY_AUTHORITY, leaseTtlSeconds: 45 });
    assert.equal(captured.length, 1, 'expected exactly one lease acquisition');
    const ttlMs = Date.parse(captured[0]) - before;
    assert.ok(ttlMs >= 44_000 && ttlMs <= 50_000, `lease TTL ${ttlMs}ms should be ~45s`);
  } finally {
    await lakeDb.close();
    await catalogDb.close();
  }
});
