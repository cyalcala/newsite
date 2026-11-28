import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CuratedAdapter } from '../../../river/adapters/curated.ts';
import { GitHubAdapter, normalizeGitHubRepoToCandidate } from '../../../river/adapters/github.ts';
import type { GitHubRepoPayload } from '../../../river/adapters/github.ts';
import {
  assertResolvedIpsPublic,
  isIpAddressBlocked,
  safeFetch,
  SsrfBlockedError,
  validateAdapterUrl
} from '../../../river/adapters/ssrf.ts';
import { evaluateSourcePolicy } from '../../../river/adapters/types.ts';
import type { SourceEntry } from '../../../river/shared/types.ts';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(THIS_DIR, '..', '..', 'fixtures', 'm2');

const securityPayloads = JSON.parse(
  fs.readFileSync(path.join(FIXTURES_DIR, 'security-payloads.json'), 'utf8')
) as { ssrfUrls: string[] };

const githubFixtures = JSON.parse(
  fs.readFileSync(path.join(FIXTURES_DIR, 'github-responses.json'), 'utf8')
) as Record<string, unknown>;

function makeSource(overrides: Partial<SourceEntry> = {}): SourceEntry {
  return {
    source_id: 'github_topics_ai',
    name: 'GitHub Public AI Topics',
    kind: 'github_api',
    allowed_hosts: ['api.github.com', 'github.com'],
    terms_evidence: {
      url: 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
      sha256: 'a'.repeat(64),
      captured_at: '2026-11-28T00:00:00Z',
      robots_checked: true
    },
    collection_allowed: true,
    publication_allowed: true,
    compliance_state: 'allowed',
    operational_state: 'active',
    content_scope: 'metadata_only',
    rate_budget: { requests_per_hour: 120, requests_per_run: 5 },
    cadence: 'hourly',
    kill_switch: false,
    lease_expires_at: '2027-06-01T00:00:00Z',
    ...overrides
  };
}

test('ssrf: rejects all unsafe URLs, host allowlist mismatches, and DNS-rebinding private IPs', async () => {
  for (const unsafeUrl of securityPayloads.ssrfUrls) {
    await assert.rejects(
      () => validateAdapterUrl(unsafeUrl, { skipDns: true }),
      (err: unknown) => err instanceof SsrfBlockedError
    );
  }

  // Host allowlist enforcement
  await assert.rejects(
    () =>
      validateAdapterUrl('https://huggingface.co/models', {
        allowedHosts: ['api.github.com'],
        skipDns: true
      }),
    (err: unknown) => err instanceof SsrfBlockedError
  );

  // DNS-rebinding defense: public hostname resolving to loopback / metadata / ULA IPv6
  for (const privateIp of [
    { address: '127.0.0.1', family: 4 },
    { address: '169.254.169.254', family: 4 },
    { address: '10.20.30.40', family: 4 },
    { address: '::1', family: 6 },
    { address: 'fd00::1', family: 6 },
    { address: '::ffff:127.0.0.1', family: 6 }
  ]) {
    await assert.rejects(
      () => assertResolvedIpsPublic('api.github.com', async () => [privateIp]),
      (err: unknown) => err instanceof SsrfBlockedError
    );
  }

  // Public IP resolution succeeds
  const resolved = await assertResolvedIpsPublic('api.github.com', async () => [
    { address: '140.82.112.6', family: 4 }
  ]);
  assert.equal(resolved[0].address, '140.82.112.6');
});

test('ssrf safeFetch: enforces redirect:manual and blocks redirect-to-localhost and excessive hops', async () => {
  let seenRedirectOption: string | undefined;
  const mockFetchRedirectLocal: typeof fetch = async (_url, init) => {
    seenRedirectOption = init?.redirect;
    return new Response(null, {
      status: 302,
      headers: { Location: 'https://127.0.0.1/latest/meta-data/' }
    });
  };

  await assert.rejects(
    () =>
      safeFetch('https://api.github.com/repos/a/b', {
        allowedHosts: ['api.github.com'],
        skipDns: true,
        fetchFn: mockFetchRedirectLocal
      }),
    (err: unknown) => err instanceof SsrfBlockedError
  );
  assert.equal(seenRedirectOption, 'manual');

  // Exceeding maxRedirects is blocked
  const mockLoopFetch: typeof fetch = async () =>
    new Response(null, { status: 302, headers: { Location: 'https://api.github.com/next' } });
  await assert.rejects(
    () =>
      safeFetch('https://api.github.com/start', {
        allowedHosts: ['api.github.com'],
        skipDns: true,
        maxRedirects: 2,
        fetchFn: mockLoopFetch
      }),
    (err: unknown) => err instanceof SsrfBlockedError && err.code === 'SSRF_TOO_MANY_REDIRECTS'
  );
});

test('source policy: evaluates two-axis rules, unknown source denial, expired lease, opt-out, and kill switch', () => {
  const now = '2026-11-28T12:00:00Z';
  assert.deepEqual(evaluateSourcePolicy(null, now), {
    known: false,
    collectionAllowed: false,
    publicationAllowed: false,
    reasons: ['unknown_source']
  });

  const shadow = makeSource({
    collection_allowed: true,
    publication_allowed: false,
    operational_state: 'shadow',
    compliance_state: 'needs_review'
  });
  const shadowEval = evaluateSourcePolicy(shadow, now);
  assert.equal(shadowEval.collectionAllowed, true);
  assert.equal(shadowEval.publicationAllowed, false);

  const expiredLease = makeSource({ lease_expires_at: '2026-11-01T00:00:00Z' });
  const expiredEval = evaluateSourcePolicy(expiredLease, now);
  assert.equal(expiredEval.collectionAllowed, true);
  assert.equal(expiredEval.publicationAllowed, false);
  assert.ok(expiredEval.reasons.includes('source_lease_expired'));

  const optedOut = makeSource({ opt_out: true });
  assert.equal(evaluateSourcePolicy(optedOut, now).collectionAllowed, false);
  assert.equal(evaluateSourcePolicy(optedOut, now).publicationAllowed, false);

  const killed = makeSource({ kill_switch: true });
  assert.equal(evaluateSourcePolicy(killed, now).collectionAllowed, false);
  assert.equal(evaluateSourcePolicy(killed, now).publicationAllowed, false);
});

test('CuratedAdapter: handles absent contentDir honestly and ingests valid curated fixtures', async () => {
  const adapter = new CuratedAdapter();
  const missingDir = path.join(os.tmpdir(), `nonexistent-curated-${Date.now()}`);
  const missingRes = await adapter.ingest({ contentDir: missingDir });
  assert.equal(missingRes.status, 'skipped_not_configured');
  assert.equal(missingRes.observed, 0);

  const fixtureContentDir = path.join(FIXTURES_DIR, 'curated-content');
  const res = await adapter.ingest({
    contentDir: fixtureContentDir,
    now: '2026-11-28T12:00:00Z'
  });
  assert.equal(res.status, 'ok');
  assert.equal(res.observed, 2);
  assert.equal(res.candidates[0].verification?.level, 'editorially_curated');
  assert.equal(res.candidates[1].verification?.level, 'hands_on_tested');
});

test('GitHubAdapter: missing token skips honestly, supports 200/304/429 and stable repo ID across rename', async () => {
  const adapter = new GitHubAdapter();
  const prevEnvToken = process.env.GITHUB_TOKEN;
  delete process.env.GITHUB_TOKEN;
  try {
    const noTokenRes = await adapter.ingest({ githubToken: null });
    assert.equal(noTokenRes.status, 'skipped_not_configured');
    assert.equal(noTokenRes.reason, 'missing_github_token');
  } finally {
    if (prevEnvToken !== undefined) process.env.GITHUB_TOKEN = prevEnvToken;
  }

  // 200 OK with pagination + rename preserving github:repo:700001
  let callNum = 0;
  const mockFetch200: typeof fetch = async () => {
    callNum += 1;
    const body = callNum === 1 ? githubFixtures.page1_success : githubFixtures.page2_success;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        etag: `"etag-page-${callNum}"`,
        'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': '4500',
        'x-ratelimit-reset': '1795828800'
      }
    });
  };

  const res200 = await adapter.ingest({
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    perPage: 2,
    maxPages: 2,
    queries: ['topic:ai-tools'],
    fetchFn: mockFetch200
  });
  assert.equal(res200.status, 'ok');
  assert.equal(res200.observed, 3);
  assert.equal(res200.coverageNote, 'partitioned_sample_non_exhaustive');
  assert.equal(res200.candidates[0].stable_id, 'github:repo:700001');
  assert.equal(res200.candidates[1].license?.spdx, null);
  assert.equal(res200.candidates[1].license?.commercial_use, 'unknown');

  // Rename/transfer produces same stable_id
  const resRenamed = await adapter.ingest({
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    queries: ['topic:ai-tools'],
    fetchFn: async () =>
      new Response(JSON.stringify(githubFixtures.renamed_repo_update), {
        status: 200,
        headers: { 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4400' }
      })
  });
  assert.equal(resRenamed.candidates[0].stable_id, 'github:repo:700001');
  assert.equal(
    resRenamed.candidates[0].canonical_url,
    'https://github.com/ai-builders-collective/open-llm-runner'
  );

  // 304 Not Modified
  const res304 = await adapter.ingest({
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    queries: ['topic:ai-tools'],
    fetchFn: async () => new Response(null, { status: 304, headers: { etag: '"etag-page-1"' } })
  });
  assert.equal(res304.status, 'not_modified');
  assert.equal(res304.observed, 0);

  // 429 Rate Limited
  const res429 = await adapter.ingest({
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    queries: ['topic:ai-tools'],
    fetchFn: async () =>
      new Response(JSON.stringify({ message: 'rate limit exceeded' }), {
        status: 429,
        headers: {
          'retry-after': '60',
          'x-ratelimit-limit': '5000',
          'x-ratelimit-remaining': '0'
        }
      })
  });
  assert.equal(res429.status, 'rate_limited');
  assert.equal(res429.quotaHeadroom?.remaining, 0);
});

test('ssrf regressions: allowedEndpoints traversal/boundary, cross-origin redirect header stripping, and IPv6 special-use defense', async () => {
  const allowed = ['https://api.github.com/search/repositories'];
  for (const badUrl of [
    'https://api.github.com/search/repositories/../users',
    'https://api.github.com/search/repositories/%2e%2e/users',
    'https://api.github.com/search/repositories/%2E/users',
    'https://api.github.com/search/repositories/.',
    'https://api.github.com/search/repositories-evil'
  ]) {
    await assert.rejects(
      () => validateAdapterUrl(badUrl, { allowedEndpoints: allowed, skipDns: true }),
      (err: unknown) => err instanceof SsrfBlockedError
    );
  }

  const okUrl = await validateAdapterUrl(
    'https://api.github.com:443/search/repositories?q=ai',
    { allowedEndpoints: allowed, skipDns: true }
  );
  assert.equal(okUrl.url, 'https://api.github.com/search/repositories?q=ai');

  // Extra IPv6 special-use ranges: fec0::/10, 100::/64, 2001:2::/48
  for (const blockedIpv6 of ['fec0::1', '100::1', '2001:2::1']) {
    assert.equal(isIpAddressBlocked(blockedIpv6), true);
    await assert.rejects(
      () => validateAdapterUrl(`https://[${blockedIpv6}]/`, { skipDns: true }),
      (err: unknown) => err instanceof SsrfBlockedError
    );
  }

  // Cross-origin redirect strips Authorization, Proxy-Authorization, Cookie across Record, Headers, and tuples
  const headerVariants = [
    { Authorization: 'Bearer secret', 'Proxy-Authorization': 'Basic abc', Cookie: 'sid=1', 'X-Safe': 'ok' },
    new Headers([
      ['authorization', 'Bearer secret'],
      ['proxy-authorization', 'Basic abc'],
      ['cookie', 'sid=1'],
      ['x-safe', 'ok']
    ]),
    [
      ['Authorization', 'Bearer secret'],
      ['Proxy-Authorization', 'Basic abc'],
      ['Cookie', 'sid=1'],
      ['X-Safe', 'ok']
    ] as Array<[string, string]>
  ];

  for (const hdrs of headerVariants) {
    const seenHeadersByHop: Array<Headers> = [];
    let hop = 0;
    const res = await safeFetch('https://api.github.com/start', {
      allowedHosts: ['api.github.com', 'codeload.github.com'],
      skipDns: true,
      headers: hdrs,
      fetchFn: async (_url, init) => {
        hop += 1;
        seenHeadersByHop.push(new Headers(init?.headers));
        if (hop === 1) {
          return new Response(null, { status: 302, headers: { Location: 'https://api.github.com/same-origin' } });
        }
        if (hop === 2) {
          return new Response(null, { status: 302, headers: { Location: 'https://codeload.github.com/cross-origin' } });
        }
        return new Response('ok', { status: 200 });
      }
    });
    assert.equal(res.status, 200);
    // Hop 1 & 2 (same origin): sensitive headers preserved
    assert.equal(seenHeadersByHop[0].get('authorization'), 'Bearer secret');
    assert.equal(seenHeadersByHop[1].get('authorization'), 'Bearer secret');
    assert.equal(seenHeadersByHop[1].get('cookie'), 'sid=1');
    // Hop 3 (cross origin): sensitive headers stripped, safe header kept
    assert.equal(seenHeadersByHop[2].get('authorization'), null);
    assert.equal(seenHeadersByHop[2].get('proxy-authorization'), null);
    assert.equal(seenHeadersByHop[2].get('cookie'), null);
    assert.equal(seenHeadersByHop[2].get('x-safe'), 'ok');
  }
});

test('GitHubAdapter regressions: multi-query ETag isolation, token trimming, topic slug, SPDX classes, noassertion, 403 and low quota', async () => {
  const adapter = new GitHubAdapter();

  // Whitespace-only token skipped; trimmed token sent cleanly
  const prevEnvToken = process.env.GITHUB_TOKEN;
  delete process.env.GITHUB_TOKEN;
  try {
    const wsRes = await adapter.ingest({ githubToken: '   \n\t  ' });
    assert.equal(wsRes.status, 'skipped_not_configured');
  } finally {
    if (prevEnvToken !== undefined) process.env.GITHUB_TOKEN = prevEnvToken;
  }

  const seenIfNoneMatch: Array<string | null> = [];
  const seenAuth: Array<string | null> = [];
  let reqIdx = 0;
  const multiQueryRes = await adapter.ingest({
    githubToken: '  trimmed_gh_token_123 \n',
    skipDns: true,
    perPage: 10,
    maxPages: 5,
    queries: ['topic:ai-tools', 'topic:llm'],
    fetchFn: async (_url, init) => {
      reqIdx += 1;
      const h = new Headers(init?.headers);
      seenIfNoneMatch.push(h.get('if-none-match'));
      seenAuth.push(h.get('authorization'));
      return new Response(
        JSON.stringify(reqIdx === 1 ? githubFixtures.page1_success : githubFixtures.page2_success),
        {
          status: 200,
          headers: {
            etag: `"etag-q-${reqIdx}"`,
            'x-ratelimit-limit': '5000',
            'x-ratelimit-remaining': '4500'
          }
        }
      );
    }
  });
  assert.equal(multiQueryRes.status, 'ok');
  assert.deepEqual(seenAuth, ['Bearer trimmed_gh_token_123', 'Bearer trimmed_gh_token_123']);
  assert.deepEqual(seenIfNoneMatch, [null, null], 'Query 1 ETag must not leak into Query 2');

  // Topic slugification and SPDX mapping (OSI, non-commercial, source-available, unknown, NOASSERTION)
  const baseRepo = (githubFixtures.page1_success as { items: GitHubRepoPayload[] }).items[0];
  const cppCand = normalizeGitHubRepoToCandidate(
    { ...baseRepo, id: 710001, topics: ['c++'] },
    'github_topics_ai',
    '2026-11-28T00:00:00Z'
  );
  assert.deepEqual(cppCand.categories, ['c']);
  assert.match(cppCand.categories![0], /^[a-z0-9]+(?:-[a-z0-9]+)*$/);

  const nonCommCand = normalizeGitHubRepoToCandidate(
    {
      ...baseRepo,
      id: 710002,
      license: { key: 'cc-by-nc-4.0', name: 'CC-BY-NC-4.0', spdx_id: 'CC-BY-NC-4.0', url: null }
    },
    'github_topics_ai',
    '2026-11-28T00:00:00Z'
  );
  assert.equal(nonCommCand.access.class, 'personal_noncommercial');
  assert.equal(nonCommCand.license?.commercial_use, 'noncommercial_only');

  const sourceAvailCand = normalizeGitHubRepoToCandidate(
    {
      ...baseRepo,
      id: 710003,
      license: { key: 'bsl-1.1', name: 'BSL-1.1', spdx_id: 'BSL-1.1', url: null }
    },
    'github_topics_ai',
    '2026-11-28T00:00:00Z'
  );
  assert.equal(sourceAvailCand.access.class, 'source_available');
  assert.equal(sourceAvailCand.license?.commercial_use, 'restricted');

  const noAssertionRepo = githubFixtures.noassertion_license_repo as GitHubRepoPayload;
  const noAssertCand = normalizeGitHubRepoToCandidate(
    noAssertionRepo,
    'github_topics_ai',
    '2026-11-28T00:00:00Z'
  );
  assert.equal(noAssertCand.access.class, 'unknown');
  assert.equal(noAssertCand.license?.spdx, null);
  assert.equal(noAssertCand.license?.commercial_use, 'unknown');

  // 403 rate limit
  const res403 = await adapter.ingest({
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    queries: ['topic:ai-tools'],
    fetchFn: async () =>
      new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
        status: 403,
        headers: { 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '0' }
      })
  });
  assert.equal(res403.status, 'rate_limited');

  // x-ratelimit-remaining <= 10% stops pagination early with partial status
  let quotaCalls = 0;
  const resQuotaLow = await adapter.ingest({
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    perPage: 2,
    maxPages: 3,
    queries: ['topic:ai-tools'],
    fetchFn: async () => {
      quotaCalls += 1;
      return new Response(JSON.stringify(githubFixtures.page1_success), {
        status: 200,
        headers: {
          'x-ratelimit-limit': '100',
          'x-ratelimit-remaining': '10'
        }
      });
    }
  });
  assert.equal(quotaCalls, 1);
  assert.equal(resQuotaLow.status, 'partial');
  assert.equal(resQuotaLow.quotaHeadroom?.percentRemaining, 10);
});

test('CuratedAdapter regressions: per-source rate_budget.requests_per_run and unknown-source/kill_switch denial', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-curated-reg-'));
  try {
    const contentDir = path.join(tmpDir, 'content');
    const resourcesDir = path.join(contentDir, 'resources');
    fs.mkdirSync(resourcesDir, { recursive: true });

    const fixtureRegistry = JSON.parse(
      fs.readFileSync(path.join(FIXTURES_DIR, 'curated-content', 'sources.registry.json'), 'utf8')
    ) as { schema_version: string; updated_at: string; sources: SourceEntry[] };

    const srcA = { ...fixtureRegistry.sources[0], source_id: 'curated_src_a', rate_budget: { requests_per_hour: 50, requests_per_run: 1 } };
    const srcB = { ...fixtureRegistry.sources[0], source_id: 'curated_src_b', rate_budget: { requests_per_hour: 50, requests_per_run: 1 } };
    const srcKilled = { ...fixtureRegistry.sources[0], source_id: 'curated_src_killed', kill_switch: true };

    fs.writeFileSync(
      path.join(contentDir, 'sources.registry.json'),
      JSON.stringify({ ...fixtureRegistry, sources: [srcA, srcB, srcKilled] }, null, 2)
    );

    const sampleRes = JSON.parse(
      fs.readFileSync(path.join(FIXTURES_DIR, 'curated-content', 'resources', 'seed-ai-tools.json'), 'utf8')
    ) as Array<Record<string, unknown>>;

    const items = [
      { ...sampleRes[0], stable_id: 'curated:a1', slug: 'a1', source_id: 'curated_src_a' },
      { ...sampleRes[0], stable_id: 'curated:a2', slug: 'a2', source_id: 'curated_src_a' }, // exceeds srcA budget=1
      { ...sampleRes[1], stable_id: 'curated:b1', slug: 'b1', source_id: 'curated_src_b' }, // succeeds because budget is per-source
      { ...sampleRes[0], stable_id: 'curated:k1', slug: 'k1', source_id: 'curated_src_killed' }, // kill_switch denied
      { ...sampleRes[0], stable_id: 'curated:u1', slug: 'u1', source_id: 'curated_unknown' } // unknown source denied
    ];
    fs.writeFileSync(path.join(resourcesDir, 'items.json'), JSON.stringify(items, null, 2));

    const adapter = new CuratedAdapter();
    const res = await adapter.ingest({
      contentDir,
      now: '2026-11-28T12:00:00Z'
    });
    assert.equal(res.status, 'partial');
    assert.equal(res.observed, 2);
    assert.deepEqual(res.candidates.map((c) => c.stable_id), ['curated:a1', 'curated:b1']);
    assert.ok(res.errors.some((e) => e.includes('rate_budget.requests_per_run reached for "curated_src_a"')));
    assert.ok(res.errors.some((e) => e.includes('kill_switch_active')));
    assert.ok(res.errors.some((e) => e.includes('unknown source_id "curated_unknown"')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
