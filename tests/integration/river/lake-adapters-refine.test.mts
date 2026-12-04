import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GitHubAdapter } from '../../../river/adapters/github.ts';
import { openLakeDb } from '../../../river/lake/db.ts';
import type { LibsqlLikeClient } from '../../../river/lake/db.ts';
import { migrateLake } from '../../../river/lake/migrator.ts';
import {
  acquireLease,
  pruneExpiredFetches,
  recordFetch,
  recordSightingAndCandidate,
  releaseLease
} from '../../../river/lake/repository.ts';
import { inspectLakeState } from '../../../river/lake/state.ts';
import { replayRefinery } from '../../../river/refine/replay.ts';
import { revalidateCandidates } from '../../../river/refine/revalidate.ts';
import { sha256Hex } from '../../../river/shared/hash.ts';
import type { RawCandidateInput } from '../../../river/shared/types.ts';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(THIS_DIR, '..', '..', 'fixtures', 'm2');
const githubFixtures = JSON.parse(
  fs.readFileSync(path.join(FIXTURES_DIR, 'github-responses.json'), 'utf8')
) as Record<string, unknown>;

function makeSampleCandidate(idx: number, overrides: Partial<RawCandidateInput> = {}): RawCandidateInput {
  return {
    stable_id: `github:repo:5000${idx}`,
    title: `Sample AI Tool ${idx}`,
    summary: `Deterministic sample AI resource ${idx} for integration testing.`,
    canonical_url: `https://github.com/opensource-tools/sample-ai-${idx}`,
    source_id: 'github_topics_ai',
    contributor: {
      name: 'opensource-tools',
      url: 'https://github.com/opensource-tools'
    },
    resource_type: 'repo',
    journeys: ['build'],
    categories: ['ai-tools'],
    tags: ['ai', 'cli'],
    use_cases: ['Local workflow automation'],
    skill_level: 'beginner',
    audience: ['developers'],
    access: {
      class: 'osi_open_source',
      evidence_url: `https://github.com/opensource-tools/sample-ai-${idx}/blob/main/LICENSE`
    },
    license: {
      spdx: 'MIT',
      commercial_use: 'allowed',
      evidence_url: `https://github.com/opensource-tools/sample-ai-${idx}/blob/main/LICENSE`
    },
    verification: {
      level: 'source_verified',
      last_verified_at: '2026-11-28T00:00:00Z',
      evidence_urls: [`https://github.com/opensource-tools/sample-ai-${idx}`]
    },
    first_discovered_at: '2026-11-20T00:00:00Z',
    upstream_updated_at: '2026-11-25T00:00:00Z',
    ...overrides
  };
}

test('lake migrator & bounded fetch storage: works on @libsql/client (:memory: and file:) and node:sqlite', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-lake-'));
  try {
    const configs = [
      { label: 'libsql-memory', driver: 'libsql' as const, url: ':memory:' },
      { label: 'libsql-file', driver: 'libsql' as const, url: `file:${path.join(tmpDir, 'libsql.db')}` },
      { label: 'node-sqlite', driver: 'node-sqlite' as const, url: `file:${path.join(tmpDir, 'sqlite.db')}` }
    ];

    for (const cfg of configs) {
      const db = await openLakeDb({ driver: cfg.driver, url: cfg.url });
      try {
        const firstMig = await migrateLake(db, { now: '2026-11-28T00:00:00Z' });
        assert.ok(firstMig.applied.includes('0001_initial_lake.sql'), `${cfg.label} applied`);

        // Idempotent second run
        const secondMig = await migrateLake(db, { now: '2026-11-28T00:01:00Z' });
        assert.deepEqual(secondMig.applied, []);
        assert.ok(secondMig.alreadyApplied.includes('0001_initial_lake.sql'));

        // Bounded payload truncation + retained SHA-256 vs upstream SHA-256
        const largePayload = '🚀'.repeat(40); // 160 bytes UTF-8
        const fetchRes = await recordFetch(db, {
          sourceId: 'github_topics_ai',
          fetchUrl: 'https://api.github.com/search/repositories',
          httpStatus: 200,
          fetchedAt: '2026-11-28T00:00:00Z',
          payload: largePayload,
          maxBytes: 25,
          ttlDays: 7
        });
        assert.equal(fetchRes.truncated, true);
        assert.ok(fetchRes.bytes <= 25);
        assert.equal(fetchRes.upstreamBodySha256, sha256Hex(Buffer.from(largePayload, 'utf8')));

        const storedFetch = await db.executeRead('SELECT payload, payload_sha256, truncated, bytes FROM lake_fetches WHERE id = ?', [fetchRes.id]);
        const retainedText = String(storedFetch.rows[0].payload);
        assert.equal(storedFetch.rows[0].truncated, 1);
        assert.equal(storedFetch.rows[0].payload_sha256, sha256Hex(Buffer.from(retainedText, 'utf8')));
        assert.equal(retainedText.includes('\uFFFD'), false);

        // Lease CAS fencing
        const l1 = await acquireLease(db, 'publish', 'worker-a', 60, '2026-11-28T00:00:00Z');
        assert.equal(l1.acquired, true);
        assert.equal(l1.fencingToken, 1);
        const l2 = await acquireLease(db, 'publish', 'worker-b', 60, '2026-11-28T00:00:30Z');
        assert.equal(l2.acquired, false);
        const l3 = await acquireLease(db, 'publish', 'worker-b', 60, '2026-11-28T00:02:00Z');
        assert.equal(l3.acquired, true);
        assert.equal(l3.fencingToken, 2);
        assert.equal(await releaseLease(db, 'publish', 'worker-b', 2), true);

        // Prune expired fetch
        const pruned = await pruneExpiredFetches(db, '2026-12-10T00:00:00Z');
        assert.equal(pruned, 1);
      } finally {
        await db.close();
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('db retry & state honesty: retries transient reads, never retries writes, returns null counts on DB error', async () => {
  let readAttempts = 0;
  let writeAttempts = 0;

  const mockClient: LibsqlLikeClient = {
    async execute(stmt) {
      const sql = typeof stmt === 'string' ? stmt : stmt.sql;
      if (sql.trim().toUpperCase().startsWith('SELECT')) {
        readAttempts += 1;
        if (readAttempts < 3) {
          const err = new Error('transient socket reset libsql://u:secret_pw@host/db') as Error & {
            code: string;
          };
          err.code = 'ECONNRESET';
          throw err;
        }
        return { rows: [{ ok: 1 }], columns: ['ok'], rowsAffected: 0 };
      }
      writeAttempts += 1;
      const writeErr = new Error('ambiguous timeout on write ghp_secret12345') as Error & {
        code: string;
      };
      writeErr.code = 'ETIMEDOUT';
      throw writeErr;
    },
    async batch() {
      return [];
    },
    async transaction() {
      throw new Error('not used');
    },
    async executeMultiple() {},
    close() {}
  };

  const db = await openLakeDb({ driver: 'libsql', client: mockClient, maxReadRetries: 3, retryDelayMs: 1 });
  const readRes = await db.executeRead('SELECT 1 AS ok');
  assert.equal(readAttempts, 3);
  assert.equal(readRes.rows[0].ok, 1);

  await assert.rejects(
    () => db.execute('INSERT INTO lake_cursors VALUES (?, ?, ?)', ['k', 'v', '2026-11-28T00:00:00Z']),
    (err: unknown) => err instanceof Error && !err.message.includes('ghp_secret12345')
  );
  assert.equal(writeAttempts, 1, 'Write must NEVER automatically retry');

  // inspectLakeState on broken DB returns counts: null, never 0
  const badDb = await openLakeDb({ driver: 'libsql', url: ':memory:' });
  try {
    // Tables not migrated -> query fails
    const stateErr = await inspectLakeState(badDb);
    assert.equal(stateErr.ok, false);
    assert.equal(stateErr.counts, null);
    assert.ok(typeof stateErr.error === 'string' && stateErr.error.length > 0);
  } finally {
    await badDb.close();
  }
});

test('Q1 & replay idempotency: concurrent sightings increment atomically; keyset replay traverses backlog and emits 0 decisions on rerun', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-q1-'));
  try {
    const db = await openLakeDb({ driver: 'libsql', url: `file:${path.join(tmpDir, 'lake.db')}` });
    try {
      await migrateLake(db);

      // Q1: Concurrent duplicate sightings increment sighting_count atomically without lost update
      const c1 = makeSampleCandidate(1);
      await Promise.all([
        recordSightingAndCandidate(db, {
          stableId: c1.stable_id!,
          canonicalUrl: c1.canonical_url,
          canonicalUrlHash: sha256Hex(c1.canonical_url),
          sourceId: c1.source_id,
          title: c1.title,
          summary: c1.summary,
          resourceType: c1.resource_type,
          accessClass: c1.access.class!,
          seenAt: '2026-11-28T00:00:00Z',
          metadataJson: JSON.stringify(c1)
        }),
        recordSightingAndCandidate(db, {
          stableId: c1.stable_id!,
          canonicalUrl: c1.canonical_url,
          canonicalUrlHash: sha256Hex(c1.canonical_url),
          sourceId: c1.source_id,
          title: c1.title,
          summary: c1.summary,
          resourceType: c1.resource_type,
          accessClass: c1.access.class!,
          seenAt: '2026-11-28T00:00:00Z',
          metadataJson: JSON.stringify(c1)
        }),
        recordSightingAndCandidate(db, {
          stableId: c1.stable_id!,
          canonicalUrl: c1.canonical_url,
          canonicalUrlHash: sha256Hex(c1.canonical_url),
          sourceId: c1.source_id,
          title: c1.title,
          summary: c1.summary,
          resourceType: c1.resource_type,
          accessClass: c1.access.class!,
          seenAt: '2026-11-28T00:00:00Z',
          metadataJson: JSON.stringify(c1)
        })
      ]);

      const candRow = await db.executeRead('SELECT sighting_count FROM lake_candidates WHERE stable_id = ?', [
        c1.stable_id!
      ]);
      assert.equal(Number(candRow.rows[0].sighting_count), 3);

      // Add 4 more candidates so total = 5 > batchSize = 2
      for (let i = 2; i <= 5; i += 1) {
        const ci = makeSampleCandidate(i);
        await recordSightingAndCandidate(db, {
          stableId: ci.stable_id!,
          canonicalUrl: ci.canonical_url,
          canonicalUrlHash: sha256Hex(ci.canonical_url),
          sourceId: ci.source_id,
          title: ci.title,
          summary: ci.summary,
          resourceType: ci.resource_type,
          accessClass: ci.access.class!,
          seenAt: '2026-11-28T00:00:00Z',
          metadataJson: JSON.stringify(ci)
        });
      }

      // First replay across 3 keyset batches (batchSize = 2)
      const pass1 = await replayRefinery(db, {
        policyVersion: 'policy_v1',
        batchSize: 2,
        now: '2026-11-28T12:00:00Z'
      });
      assert.equal(pass1.processed, 5);
      assert.equal(pass1.updated, 5);
      assert.equal(pass1.decisionsEmitted, 5);
      assert.equal(pass1.intentsStaged, 5);
      assert.equal(pass1.batchesRun, 3);

      // Second replay with resetCursor and same policyVersion -> 0 new decisions
      const pass2 = await replayRefinery(db, {
        policyVersion: 'policy_v1',
        batchSize: 2,
        resetCursor: true,
        now: '2026-11-28T12:00:00Z'
      });
      assert.equal(pass2.processed, 5);
      assert.equal(pass2.unchanged, 5);
      assert.equal(pass2.decisionsEmitted, 0);

      const stateReport = await inspectLakeState(db, '2026-11-28T12:05:00Z');
      assert.equal(stateReport.ok, true);
      assert.equal(stateReport.counts?.qualified, 5);
      assert.equal(stateReport.counts?.replayed, 5);
    } finally {
      await db.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Q2 & revalidation: expires ended events, withdraws free->paid_only, quarantines archived/dead links while preserving provenance', async () => {
  const db = await openLakeDb({ driver: 'libsql', url: ':memory:' });
  try {
    await migrateLake(db);

    const eventCand = makeSampleCandidate(10, {
      access: {
        class: 'time_limited_event',
        evidence_url: 'https://huggingface.co/events/ai-summit'
      },
      event: {
        starts_at: '2026-11-01T00:00:00Z',
        ends_at: '2026-11-27T00:00:00Z'
      }
    });
    const paidShiftCand = makeSampleCandidate(11, {
      access: {
        class: 'paid_only',
        evidence_url: 'https://huggingface.co/pricing'
      }
    });
    const archivedCand = makeSampleCandidate(12, {
      metrics: {
        github_stars: 100,
        forks: 10,
        archived: true,
        last_push_at: '2025-01-01T00:00:00Z'
      }
    });
    const deadLinkCand = makeSampleCandidate(13);

    for (const c of [eventCand, paidShiftCand, archivedCand, deadLinkCand]) {
      await recordSightingAndCandidate(db, {
        stableId: c.stable_id!,
        canonicalUrl: c.canonical_url,
        canonicalUrlHash: sha256Hex(c.canonical_url),
        sourceId: c.source_id,
        title: c.title,
        summary: c.summary,
        resourceType: c.resource_type,
        accessClass: c.access.class!,
        discoveredAt: '2026-11-01T00:00:00Z',
        initialState: 'published',
        seenAt: '2026-11-28T00:00:00Z',
        metadataJson: JSON.stringify(c)
      });
      await db.execute(
        "UPDATE lake_candidates SET first_published_at = '2026-11-05T00:00:00Z' WHERE stable_id = ?",
        [c.stable_id!]
      );
    }

    const reval = await revalidateCandidates(db, {
      policyVersion: 'policy_v1',
      now: '2026-11-28T12:00:00Z',
      checkUrls: true,
      skipDns: true,
      fetchFn: async () => new Response(null, { status: 404 })
    });

    assert.equal(reval.checked, 4);
    assert.equal(reval.expired, 2); // eventCand + deadLinkCand
    assert.equal(reval.withdrawn, 1); // paidShiftCand
    assert.equal(reval.quarantined, 1); // archivedCand
    assert.equal(reval.intentsStaged, 4);

    // Provenance preserved
    const prov = await db.executeRead(
      'SELECT stable_id, first_discovered_at, first_published_at, state FROM lake_candidates ORDER BY id ASC'
    );
    for (const row of prov.rows) {
      assert.equal(row.first_discovered_at, '2026-11-01T00:00:00Z');
      assert.equal(row.first_published_at, '2026-11-05T00:00:00Z');
    }
  } finally {
    await db.close();
  }
});

test('Q7 & Q13: GitHubAdapter rate-limit 429 recovery and two incremental runs with durable cursors', async () => {
  const db = await openLakeDb({ driver: 'libsql', url: ':memory:' });
  try {
    await migrateLake(db);
    const adapter = new GitHubAdapter();

    // Run 1: Page 1 succeeds, Page 2 hits 429 -> checkpoint cursor saved at page 2
    let reqNum = 0;
    const run1 = await adapter.ingest({
      db,
      githubToken: 'synthetic_q7_token',
      skipDns: true,
      perPage: 2,
      maxPages: 3,
      queries: ['topic:ai-tools'],
      now: '2026-11-28T10:00:00Z',
      fetchFn: async () => {
        reqNum += 1;
        if (reqNum === 1) {
          return new Response(JSON.stringify(githubFixtures.page1_success), {
            status: 200,
            headers: {
              etag: '"q13-p1"',
              'x-ratelimit-limit': '5000',
              'x-ratelimit-remaining': '4000'
            }
          });
        }
        return new Response(JSON.stringify({ message: 'rate limit' }), {
          status: 429,
          headers: { 'retry-after': '30', 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '0' }
        });
      }
    });
    assert.equal(run1.status, 'partial');
    assert.equal(run1.observed, 2);

    // Run 2: Resumes from durable cursor at page 2 and fetches page2_success
    let requestedUrlRun2 = '';
    const run2 = await adapter.ingest({
      db,
      githubToken: 'synthetic_q7_token',
      skipDns: true,
      perPage: 2,
      maxPages: 3,
      queries: ['topic:ai-tools'],
      now: '2026-11-28T11:00:00Z',
      fetchFn: async (input) => {
        requestedUrlRun2 = String(input);
        return new Response(JSON.stringify(githubFixtures.page2_success), {
          status: 200,
          headers: {
            etag: '"q13-p2"',
            'x-ratelimit-limit': '5000',
            'x-ratelimit-remaining': '4999'
          }
        });
      }
    });
    assert.ok(requestedUrlRun2.includes('page=2'), `Expected resume on page=2, got ${requestedUrlRun2}`);
    assert.equal(run2.status, 'ok');
    assert.equal(run2.observed, 1);

    const replay = await replayRefinery(db, {
      policyVersion: 'policy_v1',
      now: '2026-11-28T11:05:00Z'
    });
    assert.equal(replay.processed, 3);
    assert.equal(replay.decisionsEmitted, 3);
  } finally {
    await db.close();
  }
});

test('replayRefinery advancing now idempotency (published & unpublished) and recordSightingAndCandidate metadata preservation', async () => {
  const db = await openLakeDb({ driver: 'libsql', url: ':memory:' });
  try {
    await migrateLake(db);

    const pubCand = makeSampleCandidate(31);
    const unpubCand = makeSampleCandidate(32);

    for (const c of [pubCand, unpubCand]) {
      await recordSightingAndCandidate(db, {
        stableId: c.stable_id!,
        canonicalUrl: c.canonical_url,
        canonicalUrlHash: sha256Hex(c.canonical_url),
        sourceId: c.source_id,
        title: c.title,
        summary: c.summary,
        resourceType: c.resource_type,
        accessClass: c.access.class!,
        discoveredAt: '2026-11-20T00:00:00Z',
        initialState: 'observed',
        seenAt: '2026-11-28T00:00:00Z',
        metadataJson: JSON.stringify(c)
      });
    }

    // Mark pubCand as having been previously published while leaving unpubCand unpublished
    await db.execute(
      "UPDATE lake_candidates SET first_published_at = '2026-11-21T00:00:00Z' WHERE stable_id = ?",
      [pubCand.stable_id!]
    );

    const pass1 = await replayRefinery(db, {
      policyVersion: 'policy_v1',
      now: '2026-11-28T12:00:00Z'
    });
    assert.equal(pass1.processed, 2);
    assert.equal(pass1.updated, 2);
    assert.equal(pass1.decisionsEmitted, 2);

    // Re-sighting an already-qualified candidate must preserve refined state and metadata_json
    const resight = await recordSightingAndCandidate(db, {
      stableId: unpubCand.stable_id!,
      canonicalUrl: unpubCand.canonical_url,
      canonicalUrlHash: sha256Hex(unpubCand.canonical_url),
      sourceId: unpubCand.source_id,
      title: 'Raw Unrefined Re-Sighting Title',
      summary: 'Raw unrefined summary',
      resourceType: unpubCand.resource_type,
      accessClass: 'unknown',
      initialState: 'observed',
      seenAt: '2026-11-29T00:00:00Z',
      metadataJson: JSON.stringify({ raw: true })
    });
    assert.equal(resight.state, 'qualified');
    assert.equal(resight.sightingCount, 2);
    const rowAfterResight = await db.executeRead(
      'SELECT title, access_class, metadata_json FROM lake_candidates WHERE stable_id = ?',
      [unpubCand.stable_id!]
    );
    assert.equal(rowAfterResight.rows[0].title, unpubCand.title);
    assert.equal(rowAfterResight.rows[0].access_class, 'osi_open_source');
    assert.equal(JSON.parse(String(rowAfterResight.rows[0].metadata_json)).raw, undefined);

    // Advancing now timestamp (including across 45 days) must remain idempotent for BOTH published & unpublished
    const pass2 = await replayRefinery(db, {
      policyVersion: 'policy_v1',
      resetCursor: true,
      now: '2027-01-15T12:00:00Z'
    });
    assert.equal(pass2.processed, 2);
    assert.equal(pass2.unchanged, 2);
    assert.equal(pass2.decisionsEmitted, 0);
    assert.equal(pass2.intentsStaged, 0);
  } finally {
    await db.close();
  }
});

test('revalidateCandidates regressions: multi-batch keyset pagination, rejected counter, and no spurious D1 intents on unpublished rows', async () => {
  const db = await openLakeDb({ driver: 'libsql', url: ':memory:' });
  try {
    await migrateLake(db);

    // 5 candidates (> batchSize=2):
    // 41: unpublished qualified -> paid_only => rejected, NO D1 intent
    // 42: unpublished qualified -> expired event => expired, NO D1 intent
    // 43: unpublished qualified -> healthy => unchanged
    // 44: published -> paid_only => withdrawn, 1 D1 intent
    // 45: published -> expired event => expired, 1 D1 intent
    const c41 = makeSampleCandidate(41, { access: { class: 'paid_only', evidence_url: 'https://github.com/a/41' } });
    const c42 = makeSampleCandidate(42, {
      access: { class: 'time_limited_event', evidence_url: 'https://github.com/a/42' },
      event: { starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-11-20T00:00:00Z' }
    });
    const c43 = makeSampleCandidate(43);
    const c44 = makeSampleCandidate(44, { access: { class: 'paid_only', evidence_url: 'https://github.com/a/44' } });
    const c45 = makeSampleCandidate(45, {
      access: { class: 'time_limited_event', evidence_url: 'https://github.com/a/45' },
      event: { starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-11-20T00:00:00Z' }
    });

    for (const [cand, state, pubAt] of [
      [c41, 'qualified', null],
      [c42, 'qualified', null],
      [c43, 'qualified', null],
      [c44, 'published', '2026-11-05T00:00:00Z'],
      [c45, 'published', '2026-11-05T00:00:00Z']
    ] as const) {
      await recordSightingAndCandidate(db, {
        stableId: cand.stable_id!,
        canonicalUrl: cand.canonical_url,
        canonicalUrlHash: sha256Hex(cand.canonical_url),
        sourceId: cand.source_id,
        title: cand.title,
        summary: cand.summary,
        resourceType: cand.resource_type,
        accessClass: cand.access.class!,
        initialState: state,
        seenAt: '2026-11-28T00:00:00Z',
        metadataJson: JSON.stringify(cand)
      });
      if (pubAt) {
        await db.execute('UPDATE lake_candidates SET first_published_at = ? WHERE stable_id = ?', [
          pubAt,
          cand.stable_id!
        ]);
      }
    }

    const res = await revalidateCandidates(db, {
      policyVersion: 'policy_v1',
      now: '2026-11-28T12:00:00Z',
      batchSize: 2,
      checkUrls: false
    });

    assert.equal(res.checked, 5);
    assert.equal(res.rejected, 1);
    assert.equal(res.expired, 2);
    assert.equal(res.withdrawn, 1);
    assert.equal(res.unchanged, 1);
    assert.equal(res.intentsStaged, 2);

    const intentsRes = await db.executeRead('SELECT stable_id, action FROM lake_publication_intents ORDER BY stable_id ASC');
    assert.equal(intentsRes.rows.length, 2);
    assert.deepEqual(
      intentsRes.rows.map((r) => ({ stable_id: r.stable_id, action: r.action })),
      [
        { stable_id: c44.stable_id!, action: 'withdraw' },
        { stable_id: c45.stable_id!, action: 'expire' }
      ]
    );
  } finally {
    await db.close();
  }
});

test('GitHubAdapter consecutive_failures increments across errors and resets on recovery', async () => {
  const db = await openLakeDb({ driver: 'libsql', url: ':memory:' });
  try {
    await migrateLake(db);
    const adapter = new GitHubAdapter();

    await adapter.ingest({
      db,
      githubToken: 'synthetic_fail_tok',
      skipDns: true,
      queries: ['topic:ai-tools'],
      now: '2026-11-28T10:00:00Z',
      fetchFn: async () => new Response('Server Error', { status: 500 })
    });
    let srcRow = await db.executeRead(
      "SELECT health, consecutive_failures FROM lake_sources WHERE source_id = 'github_topics_ai'"
    );
    assert.equal(Number(srcRow.rows[0].consecutive_failures), 1);

    await adapter.ingest({
      db,
      githubToken: 'synthetic_fail_tok',
      skipDns: true,
      queries: ['topic:ai-tools'],
      now: '2026-11-28T10:05:00Z',
      fetchFn: async () => new Response('Rate limited', { status: 403 })
    });
    srcRow = await db.executeRead(
      "SELECT health, consecutive_failures FROM lake_sources WHERE source_id = 'github_topics_ai'"
    );
    assert.equal(srcRow.rows[0].health, 'rate_limited');
    assert.equal(Number(srcRow.rows[0].consecutive_failures), 2);

    await adapter.ingest({
      db,
      githubToken: 'synthetic_fail_tok',
      skipDns: true,
      queries: ['topic:ai-tools'],
      now: '2026-11-28T10:10:00Z',
      fetchFn: async () =>
        new Response(JSON.stringify(githubFixtures.page2_success), {
          status: 200,
          headers: { 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4999' }
        })
    });
    srcRow = await db.executeRead(
      "SELECT health, consecutive_failures FROM lake_sources WHERE source_id = 'github_topics_ai'"
    );
    assert.equal(srcRow.rows[0].health, 'healthy');
    assert.equal(Number(srcRow.rows[0].consecutive_failures), 0);
  } finally {
    await db.close();
  }
});

test('node:sqlite regressions: INSERT VALUES (RETURNING), WITH ... INSERT, concurrent transaction + execute serialization, and invalid UTF-8 fetch capping', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-sqlite-reg-'));
  try {
    const db = await openLakeDb({
      driver: 'node-sqlite',
      url: `file:${path.join(tmpDir, 'reg.db')}`
    });
    try {
      await migrateLake(db);

      // INSERT with string literal 'RETURNING' must use stmt.run() and return rowsAffected = 1
      const ins = await db.execute(
        "INSERT INTO lake_cursors (cursor_key, cursor_value, updated_at) VALUES (?, 'RETURNING', ?)",
        ['k_returning', '2026-11-28T00:00:00Z']
      );
      assert.equal(ins.rowsAffected, 1);

      // WITH ... INSERT CTE without RETURNING must also route to stmt.run()
      const cteIns = await db.execute(
        "WITH src AS (SELECT 'k_cte' AS k, 'v_cte' AS v, '2026-11-28T00:00:00Z' AS ts) INSERT INTO lake_cursors (cursor_key, cursor_value, updated_at) SELECT k, v, ts FROM src"
      );
      assert.equal(cteIns.rowsAffected, 1);

      // Concurrent transaction + standalone execute must serialize cleanly without interleaving mid-tx
      await Promise.all([
        db.transaction(async (tx) => {
          await tx.execute(
            "INSERT INTO lake_cursors (cursor_key, cursor_value, updated_at) VALUES ('tx_1', 'a', '2026-11-28T00:00:00Z')"
          );
          await new Promise((r) => setTimeout(r, 15));
          await tx.execute(
            "INSERT INTO lake_cursors (cursor_key, cursor_value, updated_at) VALUES ('tx_2', 'b', '2026-11-28T00:00:00Z')"
          );
        }),
        db.execute(
          "INSERT INTO lake_cursors (cursor_key, cursor_value, updated_at) VALUES ('outside_tx', 'c', '2026-11-28T00:00:00Z')"
        )
      ]);
      const cursors = await db.executeRead('SELECT cursor_key FROM lake_cursors ORDER BY cursor_key ASC');
      assert.equal(cursors.rows.length, 5);

      // recordFetch with invalid UTF-8 Uint8Array expanding to U+FFFD (3 bytes each) must still obey maxBytes
      const invalidBytes = new Uint8Array([0xff, 0xff, 0xff, 0xff]); // 4 bytes raw, would expand to 12 bytes UTF-8
      const fetchRec = await recordFetch(db, {
        sourceId: 'github_topics_ai',
        fetchUrl: 'https://api.github.com/test',
        httpStatus: 200,
        fetchedAt: '2026-11-28T00:00:00Z',
        payload: invalidBytes,
        maxBytes: 5,
        ttlDays: 7
      });
      assert.equal(fetchRec.truncated, true);
      assert.ok(fetchRec.bytes <= 5);
      const stored = await db.executeRead('SELECT payload, payload_sha256, bytes FROM lake_fetches WHERE id = ?', [
        fetchRec.id
      ]);
      assert.ok(Number(stored.rows[0].bytes) <= 5);
      assert.equal(
        stored.rows[0].payload_sha256,
        sha256Hex(Buffer.from(String(stored.rows[0].payload), 'utf8'))
      );
    } finally {
      await db.close();
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
