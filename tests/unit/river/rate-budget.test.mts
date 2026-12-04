import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GitHubAdapter } from '../../../river/adapters/github.ts';
import { createRequestSpacer, validateRateBudget } from '../../../river/adapters/rate-budget.ts';
import type { SourceEntry } from '../../../river/shared/types.ts';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const githubFixtures = JSON.parse(
  fs.readFileSync(path.resolve(THIS_DIR, '..', '..', 'fixtures', 'm2', 'github-responses.json'), 'utf8')
) as Record<string, unknown>;

const budget = (h: unknown, r: unknown, i: unknown) => ({
  requests_per_hour: h,
  requests_per_run: r,
  min_interval_seconds: i
});

test('validateRateBudget accepts well-formed budgets', () => {
  assert.deepEqual(validateRateBudget(budget(12, 4, 3)), {
    ok: true,
    requestsPerHour: 12,
    requestsPerRun: 4,
    minIntervalMs: 3000
  });
  assert.equal(validateRateBudget(budget(1, 1, 0)).ok, true);
  assert.equal(validateRateBudget(budget(10000, 10000, 3600)).ok, true);
  const half = validateRateBudget(budget(10, 2, 0.5));
  assert.ok(half.ok && half.minIntervalMs === 500);
});

test('validateRateBudget fails closed on malformed budgets', () => {
  const bad: Array<[unknown, string]> = [
    [undefined, 'rate_budget'],
    [null, 'rate_budget'],
    [budget(0, 1, 1), 'requests_per_hour'],
    [budget(10001, 1, 1), 'requests_per_hour'],
    [budget(Number.NaN, 1, 1), 'requests_per_hour'],
    [budget('5', 1, 1), 'requests_per_hour'],
    [budget(10, 0, 1), 'requests_per_run'],
    [budget(10, 11, 1), 'requests_per_run'],
    [budget(10, 2.5, 1), 'requests_per_run'],
    [budget(10, Number.POSITIVE_INFINITY, 1), 'requests_per_run'],
    [budget(10, 2, -1), 'min_interval_seconds'],
    [budget(10, 2, 3601), 'min_interval_seconds'],
    [budget(10, 2, Number.NaN), 'min_interval_seconds'],
    [budget(10, 2, Number.POSITIVE_INFINITY), 'min_interval_seconds'],
    [budget(10, 2, '1'), 'min_interval_seconds']
  ];
  for (const [value, field] of bad) {
    const res = validateRateBudget(value);
    assert.equal(res.ok, false, JSON.stringify(value));
    assert.equal(!res.ok && res.reason, `invalid_rate_budget:${field}`);
  }
});

test('request spacer waits only the remaining interval', async () => {
  let clock = 1_000;
  const sleeps: number[] = [];
  const spacer = createRequestSpacer(
    3000,
    async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    () => clock
  );
  await spacer();
  assert.deepEqual(sleeps, []);
  clock += 1000;
  await spacer();
  assert.deepEqual(sleeps, [2000]);
  clock += 10_000;
  await spacer();
  assert.deepEqual(sleeps, [2000]);
});

function githubSource(rate: unknown): SourceEntry {
  return {
    source_id: 'github_rate_test',
    name: 'GitHub rate test',
    kind: 'github_api',
    allowed_hosts: ['api.github.com', 'github.com'],
    terms_evidence: {
      url: 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
      sha256: 'a'.repeat(64),
      captured_at: '2026-12-01T00:00:00Z',
      robots_checked: true
    },
    collection_allowed: true,
    publication_allowed: true,
    compliance_state: 'allowed',
    operational_state: 'active',
    content_scope: 'metadata_only',
    rate_budget: rate as SourceEntry['rate_budget'],
    cadence: 'hourly',
    kill_switch: false,
    lease_expires_at: '2099-01-01T00:00:00Z'
  };
}

test('GitHub adapter spaces paginated requests by min_interval_seconds', async () => {
  let calls = 0;
  const fetchFn: typeof fetch = async () => {
    calls += 1;
    const body = calls === 1 ? githubFixtures.page1_success : githubFixtures.page2_success;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4500' }
    });
  };
  const sleeps: number[] = [];
  const res = await new GitHubAdapter().ingest({
    source: githubSource(budget(12, 2, 3)),
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    perPage: 2,
    maxPages: 5,
    queries: ['topic:ai-tools'],
    fetchFn,
    sleepFn: async (ms) => {
      sleeps.push(ms);
    }
  });
  assert.equal(res.status, 'ok');
  assert.equal(calls, 2, 'requests_per_run caps pages even when maxPages is larger');
  assert.equal(sleeps.length, 1);
  assert.ok(sleeps[0] > 2900 && sleeps[0] <= 3000, `slept ${sleeps[0]}ms`);
});

test('GitHub adapter blocks a source with an invalid rate budget before fetching', async () => {
  let calls = 0;
  const res = await new GitHubAdapter().ingest({
    source: githubSource(budget(4, 10, 1)),
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    queries: ['topic:ai-tools'],
    fetchFn: async () => {
      calls += 1;
      return new Response('{}', { status: 200 });
    }
  });
  assert.equal(res.status, 'blocked');
  assert.equal(res.reason, 'invalid_rate_budget:requests_per_run');
  assert.equal(calls, 0);
});

test('GitHub adapter never exceeds requests_per_run even when maxPages asks for more', async () => {
  let calls = 0;
  const fetchFn: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify(githubFixtures.page1_success), {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4500' }
    });
  };
  await new GitHubAdapter().ingest({
    source: githubSource(budget(12, 1, 0)),
    githubToken: 'synthetic_test_token_1',
    skipDns: true,
    perPage: 2,
    maxPages: 5,
    queries: ['topic:ai-tools', 'topic:llm'],
    fetchFn,
    sleepFn: async () => {}
  });
  assert.equal(calls, 1);
});
