import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { explainRank, rankResource, validateRankingConfig, RANKING_CONFIG } from '../../../river/refine/rank.ts';
import type { RubricBreakdown } from '../../../river/refine/rank.ts';

const rubric = (total: number): RubricBreakdown => ({
  usefulness: 0, credibility: 0, documentation: 0, genuine_free_access: 0, maintenance: 0,
  ease_of_adoption: 0, license_clarity: 0, distinctiveness: 0, total
});
const noMomentum = { momentum_score: null, momentum_window_days: null, reason: 'insufficient_momentum_evidence' };
const base = {
  rubric: rubric(80), verificationLevel: 'editorially_curated' as const, accessClass: 'osi_open_source' as const,
  upstreamUpdatedAt: '2026-11-20T00:00:00Z', momentum: noMomentum, now: '2026-11-28T00:00:00Z'
};

test('ranking config file is the single source of the weights used by rankResource', () => {
  const onDisk = JSON.parse(readFileSync(new URL('../../../content/freebies/ranking.config.json', import.meta.url), 'utf8'));
  assert.deepEqual(RANKING_CONFIG, onDisk);
  // 80*0.7 + 10 (curated) + 10 (<=30d) + 6 (open access)
  assert.equal(rankResource(base).score, 82);
});

test('explainRank components sum to the unclamped score and match reasons one-to-one', () => {
  const ex = explainRank(base);
  const sum = ex.components.reduce((s, c) => s + c.points, 0);
  assert.equal(Math.round(sum * 100) / 100, ex.score);
  assert.equal(ex.components.length, ex.reasons.length);
  assert.deepEqual(ex.components.map((c) => c.label.replace(/ x 0\.7$/, '')), ex.reasons);
});

test('changing a weight in the config changes the score (ranking is configurable, not hardcoded)', () => {
  const tweaked = { ...RANKING_CONFIG, verification_bonus: { discovered: 0, source_verified: 0, editorially_curated: 0, hands_on_tested: 0 } };
  assert.equal(explainRank(base, tweaked).score, rankResource(base).score - 10);
  const noRecency = { ...RANKING_CONFIG, recency_bonus: [] };
  assert.equal(explainRank(base, noRecency).score, rankResource(base).score - 10);
});

test('validateRankingConfig rejects NaN, out-of-bounds weights, and missing sections', () => {
  assert.throws(() => validateRankingConfig({ ...RANKING_CONFIG, rubric_weight: Number.NaN }));
  assert.throws(() => explainRank(base, { ...RANKING_CONFIG, rubric_weight: Number.NaN }));
  assert.throws(() => validateRankingConfig({ ...RANKING_CONFIG, verification_bonus: { ...RANKING_CONFIG.verification_bonus, discovered: -1 } }));
  assert.throws(() => validateRankingConfig({ ...RANKING_CONFIG, trial_penalty: { classes: ['free_trial'], points: 10 } }));
  assert.throws(() => validateRankingConfig({ ...RANKING_CONFIG, momentum: { max_points: 999 } }));
});

test('trial penalty applies, momentum is only counted with a documented window, score clamps to 0..100', () => {
  const trial = explainRank({ ...base, accessClass: 'free_trial' as const });
  assert.ok(trial.reasons.includes('Free trial opt-in modifier applied'));
  assert.equal(trial.score, 80 * 0.7 + 10 + 10 - 10);
  const starsOnly = explainRank({ ...base, momentum: { momentum_score: 90, momentum_window_days: null, reason: 'x' } });
  assert.ok(!starsOnly.components.some((c) => c.key === 'momentum'));
  const documented = explainRank({ ...base, momentum: { momentum_score: 100, momentum_window_days: 30, reason: 'documented_30d_window' } });
  assert.equal(documented.components.find((c) => c.key === 'momentum')?.points, RANKING_CONFIG.momentum.max_points);
  assert.equal(rankResource({ ...base, rubric: rubric(1000) }).score <= 100, true);
  assert.equal(rankResource({ ...base, rubric: rubric(-50), accessClass: 'free_trial' as const, upstreamUpdatedAt: null }).score >= 0, true);
});
