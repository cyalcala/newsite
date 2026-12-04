import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { classifyCandidate, scoreQualityRubric } from '../../../river/refine/classify.ts';
import { evaluateQuarantine } from '../../../river/refine/quarantine.ts';
import type { RawCandidateInput } from '../../../river/shared/types.ts';

const require = createRequire(import.meta.url);
const eligibility = require('../../../river/shared/eligibility.cjs') as {
  VALID_ACCESS_CLASSES: readonly string[];
  REVIEW_TTL_DAYS: Record<string, number>;
  explainEligibility: (
    resource: unknown,
    now?: Date | string
  ) => { eligible: boolean; defaultVisible: boolean; reasons: string[] };
  isPublicEligible: (resource: unknown, now?: Date | string) => boolean;
  reviewDueAt: (resource: unknown) => string | null;
  isReviewOverdue: (resource: unknown, now?: Date | string) => boolean;
};

const NOW = '2026-11-28T12:00:00.000Z';
const NOW_MS = Date.parse(NOW);
const DAY_MS = 86_400_000;

function makeResource(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    stable_id: 'github:repo:990001',
    slug: 'temporal-fixture',
    title: 'Temporal Fixture Toolkit',
    canonical_url: 'https://github.com/opensource-tools/temporal-fixture',
    contributor: {
      name: 'opensource-tools',
      url: 'https://github.com/opensource-tools'
    },
    access: {
      class: 'osi_open_source',
      evidence_url: 'https://github.com/opensource-tools/temporal-fixture/blob/main/LICENSE'
    },
    license: {
      evidence_url: 'https://github.com/opensource-tools/temporal-fixture/blob/main/LICENSE'
    },
    verification: {
      level: 'source_verified',
      last_verified_at: NOW,
      evidence_urls: ['https://github.com/opensource-tools/temporal-fixture']
    },
    status: 'active',
    ...overrides
  };
}

function makeRawCandidate(overrides: Partial<RawCandidateInput> = {}): RawCandidateInput {
  return {
    stable_id: 'github:repo:880001',
    title: 'Open Inference Toolkit',
    summary: 'Deterministic local inference tool with documented setup steps and clear MIT licensing.',
    canonical_url: 'https://github.com/opensource-tools/open-inference-toolkit',
    source_id: 'github_topics_ai',
    contributor: {
      name: 'opensource-tools',
      url: 'https://github.com/opensource-tools'
    },
    resource_type: 'repo',
    journeys: ['build'],
    categories: ['local-inference'],
    tags: ['inference', 'cli'],
    use_cases: ['Run quantized models locally'],
    skill_level: 'intermediate',
    audience: ['developers'],
    access: {
      class: 'osi_open_source',
      limits: 'Requires local CPU/RAM',
      registration_required: false,
      account_required: false,
      cost_notes: 'Open source code; local compute applies',
      region: null,
      free_portion: 'Full repository',
      upsell: null,
      evidence_url: 'https://github.com/opensource-tools/open-inference-toolkit/blob/main/LICENSE'
    },
    license: {
      spdx: 'MIT',
      code: 'MIT',
      weights: null,
      content: null,
      commercial_use: 'allowed',
      evidence_url: 'https://github.com/opensource-tools/open-inference-toolkit/blob/main/LICENSE'
    },
    requirements: {
      os: ['linux', 'macos', 'windows'],
      hardware: '8 GB RAM',
      gpu_required: false,
      phone_friendly: false,
      setup: 'local_cli'
    },
    verification: {
      level: 'source_verified',
      last_verified_at: NOW,
      evidence_urls: ['https://github.com/opensource-tools/open-inference-toolkit']
    },
    upstream_updated_at: '2026-11-25T00:00:00Z',
    metrics: {
      github_stars: 420,
      forks: 30,
      archived: false,
      last_push_at: '2026-11-25T00:00:00Z'
    },
    ...overrides
  };
}

test('eligibility: missing or invalid last_verified_at fails closed', () => {
  const base = makeResource();
  assert.equal(eligibility.isPublicEligible(base, NOW), true);

  const missing = makeResource();
  delete (missing.verification as Record<string, unknown>).last_verified_at;
  const missingResult = eligibility.explainEligibility(missing, NOW);
  assert.equal(missingResult.eligible, false);
  assert.ok(missingResult.reasons.includes('missing_or_invalid_last_verified_at'));

  const invalid = makeResource({
    verification: {
      level: 'source_verified',
      last_verified_at: 'not-a-real-timestamp',
      evidence_urls: ['https://github.com/opensource-tools/temporal-fixture']
    }
  });
  const invalidResult = eligibility.explainEligibility(invalid, NOW);
  assert.equal(invalidResult.eligible, false);
  assert.ok(invalidResult.reasons.includes('missing_or_invalid_last_verified_at'));
});

test('eligibility: future skew allows exactly +1 day and rejects +1 day +1 ms', () => {
  const atBoundary = new Date(NOW_MS + DAY_MS).toISOString();
  const beyondBoundary = new Date(NOW_MS + DAY_MS + 1).toISOString();

  const boundary = makeResource({
    verification: {
      level: 'source_verified',
      last_verified_at: atBoundary,
      evidence_urls: ['https://github.com/opensource-tools/temporal-fixture']
    }
  });
  const boundaryResult = eligibility.explainEligibility(boundary, NOW);
  assert.equal(boundaryResult.eligible, true);
  assert.equal(boundaryResult.reasons.includes('future_last_verified_at'), false);

  const beyond = makeResource({
    verification: {
      level: 'source_verified',
      last_verified_at: beyondBoundary,
      evidence_urls: ['https://github.com/opensource-tools/temporal-fixture']
    }
  });
  const beyondResult = eligibility.explainEligibility(beyond, NOW);
  assert.equal(beyondResult.eligible, false);
  assert.ok(beyondResult.reasons.includes('future_last_verified_at'));
});

test('REVIEW_TTL_DAYS: covers all 13 reviewable classes with 30/90 day windows', () => {
  const expected30 = [
    'free_tier_limited',
    'freemium',
    'free_credits_expiring',
    'free_trial',
    'application_gated_free',
    'time_limited_event',
    'free_public_with_optional_paid'
  ];
  const expected90 = [
    'osi_open_source',
    'source_available',
    'personal_noncommercial',
    'free_hosted_no_expiry',
    'genuinely_free_membership',
    'self_hosted_compute_cost'
  ];
  const nonReviewable = ['paid_only', 'expired', 'unknown'];

  for (const cls of expected30) assert.equal(eligibility.REVIEW_TTL_DAYS[cls], 30, cls);
  for (const cls of expected90) assert.equal(eligibility.REVIEW_TTL_DAYS[cls], 90, cls);
  for (const cls of nonReviewable) assert.equal(cls in eligibility.REVIEW_TTL_DAYS, false, cls);
  for (const cls of eligibility.VALID_ACCESS_CLASSES) {
    if (nonReviewable.includes(cls)) continue;
    assert.ok(cls in eligibility.REVIEW_TTL_DAYS, `missing TTL for ${cls}`);
  }
  assert.equal(Object.keys(eligibility.REVIEW_TTL_DAYS).length, 13);
});

test('reviewDueAt / isReviewOverdue: TTL math, null for unknown class or invalid timestamp, non-blocking', () => {
  const osi = makeResource();
  assert.equal(
    eligibility.reviewDueAt(osi),
    new Date(NOW_MS + 90 * DAY_MS).toISOString()
  );
  const dueMs = Date.parse(eligibility.reviewDueAt(osi) as string);
  assert.equal(eligibility.isReviewOverdue(osi, new Date(dueMs)), false);
  assert.equal(eligibility.isReviewOverdue(osi, new Date(dueMs + 1)), true);

  const tier = makeResource({
    access: {
      class: 'free_tier_limited',
      evidence_url: 'https://github.com/opensource-tools/temporal-fixture/blob/main/LICENSE'
    }
  });
  assert.equal(
    eligibility.reviewDueAt(tier),
    new Date(NOW_MS + 30 * DAY_MS).toISOString()
  );

  const unknownClass = makeResource({ access: { class: 'unknown', evidence_url: 'https://github.com/opensource-tools/temporal-fixture/blob/main/LICENSE' } });
  assert.equal(eligibility.reviewDueAt(unknownClass), null);
  assert.equal(eligibility.isReviewOverdue(unknownClass, NOW), true);

  const invalidTs = makeResource({
    verification: {
      level: 'source_verified',
      last_verified_at: '',
      evidence_urls: ['https://github.com/opensource-tools/temporal-fixture']
    }
  });
  assert.equal(eligibility.reviewDueAt(invalidTs), null);
  assert.equal(eligibility.isReviewOverdue(invalidTs, NOW), true);
});

test('quarantine: missing, invalid, and future verification timestamps are quarantined not rejected', () => {
  const missing = makeRawCandidate({
    verification: {
      level: 'source_verified',
      evidence_urls: ['https://github.com/opensource-tools/open-inference-toolkit']
    } as RawCandidateInput['verification']
  });
  const missingResult = evaluateQuarantine(missing, NOW);
  assert.equal(missingResult.action, 'quarantine');
  assert.ok(missingResult.triggers.includes('missing_or_invalid_verification_timestamp'));

  const invalid = makeRawCandidate({
    verification: {
      level: 'source_verified',
      last_verified_at: 'garbage',
      evidence_urls: ['https://github.com/opensource-tools/open-inference-toolkit']
    }
  });
  const invalidResult = evaluateQuarantine(invalid, NOW);
  assert.equal(invalidResult.action, 'quarantine');
  assert.ok(invalidResult.triggers.includes('missing_or_invalid_verification_timestamp'));

  const future = makeRawCandidate({
    verification: {
      level: 'source_verified',
      last_verified_at: new Date(NOW_MS + 2 * DAY_MS).toISOString(),
      evidence_urls: ['https://github.com/opensource-tools/open-inference-toolkit']
    }
  });
  const futureResult = evaluateQuarantine(future, NOW);
  assert.equal(futureResult.action, 'quarantine');
  assert.ok(futureResult.triggers.includes('future_verification_timestamp'));

  const boundary = makeRawCandidate({
    verification: {
      level: 'source_verified',
      last_verified_at: new Date(NOW_MS + DAY_MS).toISOString(),
      evidence_urls: ['https://github.com/opensource-tools/open-inference-toolkit']
    }
  });
  const boundaryResult = evaluateQuarantine(boundary, NOW);
  assert.equal(boundaryResult.action, 'pass');
  assert.equal(boundaryResult.triggers.includes('future_verification_timestamp'), false);
});

test('classify: missing last_verified_at never falls back to now and is quarantined', () => {
  const candidate = makeRawCandidate({
    verification: {
      level: 'source_verified',
      evidence_urls: ['https://github.com/opensource-tools/open-inference-toolkit']
    } as RawCandidateInput['verification']
  });
  const result = classifyCandidate(candidate, 'policy_v1', NOW);
  assert.equal(result.resource.verification.last_verified_at, '');
  assert.equal(result.state, 'quarantined');
  assert.ok(result.reasons.includes('missing_or_invalid_verification_timestamp'));

  const future = classifyCandidate(
    makeRawCandidate({
      verification: {
        level: 'source_verified',
        last_verified_at: new Date(NOW_MS + 2 * DAY_MS).toISOString(),
        evidence_urls: ['https://github.com/opensource-tools/open-inference-toolkit']
      }
    }),
    'policy_v1',
    NOW
  );
  assert.equal(future.state, 'quarantined');
  assert.ok(future.reasons.includes('future_verification_timestamp'));
});

test('maintenance: missing/invalid/future evidence never outranks real stale evidence', () => {
  const noTimestamp = scoreQualityRubric(
    makeRawCandidate({ upstream_updated_at: null, metrics: { archived: false } }),
    NOW
  );
  const stale = scoreQualityRubric(
    makeRawCandidate({
      upstream_updated_at: '2024-01-01T00:00:00Z',
      metrics: { archived: false, last_push_at: '2024-01-01T00:00:00Z' }
    }),
    NOW
  );
  const invalid = scoreQualityRubric(
    makeRawCandidate({
      upstream_updated_at: null,
      metrics: { archived: false, last_push_at: 'not-a-date' }
    }),
    NOW
  );
  const future = scoreQualityRubric(
    makeRawCandidate({
      upstream_updated_at: null,
      metrics: { archived: false, last_push_at: new Date(NOW_MS + 2 * DAY_MS).toISOString() }
    }),
    NOW
  );
  const fresh = scoreQualityRubric(
    makeRawCandidate({
      upstream_updated_at: '2026-11-27T00:00:00Z',
      metrics: { archived: false, last_push_at: '2026-11-27T00:00:00Z' }
    }),
    NOW
  );
  const archived = scoreQualityRubric(
    makeRawCandidate({ metrics: { archived: true, last_push_at: '2026-11-27T00:00:00Z' } }),
    NOW
  );

  assert.equal(noTimestamp.maintenance, 2);
  assert.equal(stale.maintenance, 2);
  assert.ok(noTimestamp.maintenance <= stale.maintenance);
  assert.equal(invalid.maintenance, 2);
  assert.ok(invalid.maintenance <= stale.maintenance);
  assert.equal(future.maintenance, 2);
  assert.notEqual(future.maintenance, 10);
  assert.equal(fresh.maintenance, 10);
  assert.equal(archived.maintenance, 0);
});
