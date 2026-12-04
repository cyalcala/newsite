import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import {
  explainRank,
  validateRankingConfig,
  RANKING_CONFIG
} from '../../../river/refine/rank.ts';
import type { RankResourceInput, RubricBreakdown } from '../../../river/refine/rank.ts';
import type { AccessClass, VerificationLevel } from '../../../river/shared/types.ts';

const require = createRequire(import.meta.url);
const { VALID_ACCESS_CLASSES } = require('../../../river/shared/eligibility.cjs') as {
  VALID_ACCESS_CLASSES: readonly string[];
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(0xc0ffee);
const randInt = (min: number, max: number): number => Math.floor(rng() * (max - min + 1)) + min;
const pick = <T>(values: readonly T[]): T => values[Math.floor(rng() * values.length)];

const VERIFICATION_LEVELS = [
  'discovered',
  'source_verified',
  'editorially_curated',
  'hands_on_tested'
] as const;
const NOW = '2026-11-28T00:00:00Z';
const DAY_MS = 86_400_000;
const DATE_POOL = [
  '2026-11-20T00:00:00Z',
  '2026-11-27T00:00:00Z',
  '2026-11-28T00:00:00Z',
  '2026-12-10T00:00:00Z',
  '2026-10-01T00:00:00Z',
  '2025-01-01T00:00:00Z',
  'not-a-date',
  '',
  '2026-13-45T99:99:99Z'
];
const NO_MOMENTUM = {
  momentum_score: null,
  momentum_window_days: null,
  reason: 'insufficient_momentum_evidence'
} as const;

const rubric = (total: number): RubricBreakdown => ({
  usefulness: 0,
  credibility: 0,
  documentation: 0,
  genuine_free_access: 0,
  maintenance: 0,
  ease_of_adoption: 0,
  license_clarity: 0,
  distinctiveness: 0,
  total
});

function randomRubricTotal(): number {
  return rng() < 0.1 ? Number.NaN : randInt(-50, 200);
}

function randomMomentum() {
  if (rng() < 0.5) return { ...NO_MOMENTUM };
  return {
    momentum_score: randInt(-50, 200),
    momentum_window_days: rng() < 0.8 ? randInt(1, 90) : null,
    reason: 'property'
  };
}

function randomInput(): RankResourceInput {
  return {
    rubric: rubric(randomRubricTotal()),
    verificationLevel: pick(VERIFICATION_LEVELS) as VerificationLevel,
    accessClass: pick(VALID_ACCESS_CLASSES) as AccessClass,
    upstreamUpdatedAt: pick(DATE_POOL),
    momentum: randomMomentum(),
    now: NOW
  };
}

test('score is always finite and clamped to [0, 100]', () => {
  for (let i = 0; i < 2000; i++) {
    const { score } = explainRank(randomInput());
    assert.ok(Number.isFinite(score), `iteration ${i}: score must be finite, got ${score}`);
    assert.ok(score >= 0 && score <= 100, `iteration ${i}: score ${score} outside [0,100]`);
  }
});

test('score is monotone non-decreasing in rubric total with everything else fixed', () => {
  for (let i = 0; i < 2000; i++) {
    const t1 = randInt(-50, 200);
    const t2 = randInt(t1, 200);
    const rest = randomInput();
    const lower = explainRank({ ...rest, rubric: rubric(t1) }).score;
    const higher = explainRank({ ...rest, rubric: rubric(t2) }).score;
    assert.ok(lower <= higher, `iteration ${i}: score(${t1})=${lower} > score(${t2})=${higher}`);
  }
});

test('score is monotone non-decreasing in verification level order', () => {
  for (let i = 0; i < 2000; i++) {
    const lo = randInt(0, VERIFICATION_LEVELS.length - 1);
    const hi = randInt(lo, VERIFICATION_LEVELS.length - 1);
    const rest = randomInput();
    const lower = explainRank({ ...rest, verificationLevel: VERIFICATION_LEVELS[lo] }).score;
    const higher = explainRank({ ...rest, verificationLevel: VERIFICATION_LEVELS[hi] }).score;
    assert.ok(
      lower <= higher,
      `iteration ${i}: ${VERIFICATION_LEVELS[lo]}=${lower} > ${VERIFICATION_LEVELS[hi]}=${higher}`
    );
  }
});

test('an older update never scores higher than a newer update', () => {
  const nowMs = Date.parse(NOW);
  for (let i = 0; i < 2000; i++) {
    const newerMs = nowMs - randInt(0, 1000) * DAY_MS;
    const olderMs = newerMs - randInt(0, 1000) * DAY_MS;
    const rest = randomInput();
    const older = explainRank({ ...rest, upstreamUpdatedAt: new Date(olderMs).toISOString() }).score;
    const newer = explainRank({ ...rest, upstreamUpdatedAt: new Date(newerMs).toISOString() }).score;
    assert.ok(older <= newer, `iteration ${i}: older=${older} > newer=${newer}`);
  }
});

test('a future-dated update (now + 2 days) earns no recency component', () => {
  const nowMs = Date.parse(NOW);
  const future = new Date(nowMs + 2 * DAY_MS).toISOString();
  for (let i = 0; i < 2000; i++) {
    const rest = randomInput();
    const explanation = explainRank({ ...rest, upstreamUpdatedAt: future });
    assert.ok(
      !explanation.components.some((c) => c.key === 'recency'),
      `iteration ${i}: future update unexpectedly earned recency`
    );
    assert.ok(!explanation.reasons.some((r) => /Updated within/.test(r)));
  }
});

test('momentum is bounded by momentum.max_points and only momentum changes the score at most that much', () => {
  const maxPoints = RANKING_CONFIG.momentum.max_points;
  for (let i = 0; i < 2000; i++) {
    const rest = randomInput();
    const firstMomentum = {
      momentum_score: randInt(-50, 200),
      momentum_window_days: randInt(1, 90),
      reason: 'property'
    };
    const secondMomentum = {
      momentum_score: randInt(-50, 200),
      momentum_window_days: randInt(1, 90),
      reason: 'property'
    };
    const first = explainRank({ ...rest, momentum: firstMomentum });
    const second = explainRank({ ...rest, momentum: secondMomentum });
    const firstComponent = first.components.find((c) => c.key === 'momentum');
    const secondComponent = second.components.find((c) => c.key === 'momentum');
    assert.ok(firstComponent && firstComponent.points <= maxPoints + 1e-9);
    assert.ok(secondComponent && secondComponent.points <= maxPoints + 1e-9);
    assert.ok(firstComponent.points >= 0 && secondComponent.points >= 0);
    assert.ok(
      Math.abs(first.score - second.score) <= maxPoints + 1e-9,
      `iteration ${i}: momentum-only delta exceeded max_points`
    );
  }
});

test('validateRankingConfig enforces verification/recency/access-class invariants', () => {
  assert.throws(
    () =>
      validateRankingConfig({
        ...RANKING_CONFIG,
        verification_bonus: {
          discovered: 10,
          source_verified: 5,
          editorially_curated: 10,
          hands_on_tested: 12
        }
      }),
    /Invalid ranking config:/
  );
  assert.throws(
    () =>
      validateRankingConfig({
        ...RANKING_CONFIG,
        verification_bonus: { ...RANKING_CONFIG.verification_bonus, bonus_extra: 5 }
      }),
    /Invalid ranking config:/
  );
  assert.throws(
    () =>
      validateRankingConfig({
        ...RANKING_CONFIG,
        recency_bonus: [
          { max_age_days: 90, points: 10, label: 'ninety' },
          { max_age_days: 30, points: 6, label: 'thirty' }
        ]
      }),
    /Invalid ranking config:/
  );
  assert.throws(
    () =>
      validateRankingConfig({
        ...RANKING_CONFIG,
        recency_bonus: [
          { max_age_days: 30, points: 3, label: 'thirty' },
          { max_age_days: 90, points: 10, label: 'ninety' }
        ]
      }),
    /Invalid ranking config:/
  );
  assert.throws(
    () =>
      validateRankingConfig({
        ...RANKING_CONFIG,
        permanent_access: { classes: ['osi_open_source', 'free_trial'], points: 6 },
        trial_penalty: { classes: ['free_trial'], points: -10 }
      }),
    /Invalid ranking config:/
  );
  assert.throws(
    () =>
      validateRankingConfig({
        ...RANKING_CONFIG,
        permanent_access: { classes: ['osi_open_source', 'osi_open_source'], points: 6 }
      }),
    /Invalid ranking config:/
  );
  assert.throws(
    () =>
      validateRankingConfig({
        ...RANKING_CONFIG,
        permanent_access: { classes: ['free_lunch'], points: 6 }
      }),
    /Invalid ranking config:/
  );
});

test('validateRankingConfig accepts the real content/freebies/ranking.config.json', () => {
  const onDisk = JSON.parse(
    readFileSync(new URL('../../../content/freebies/ranking.config.json', import.meta.url), 'utf8')
  );
  assert.deepEqual(validateRankingConfig(onDisk), onDisk);
  assert.deepEqual(RANKING_CONFIG, onDisk);
});
