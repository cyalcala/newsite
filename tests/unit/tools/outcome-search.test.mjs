import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateBenchmark } from '../../../scripts/eval-search-benchmark.mjs';
import { parseOutcomeQuery } from '../../../src/freebies/tools/public/outcome-search.mjs';

test('Outcome search 64-query benchmark passes >=90% holdout top-3, 100% abstention, and 0 hard-constraint violations', () => {
  const report = evaluateBenchmark();
  assert.ok(report.holdout.total_queries >= 20, 'must hold out at least 20 queries');
  assert.ok(report.holdout.top3_useful_rate_pct >= 90, `holdout top-3 rate ${report.holdout.top3_useful_rate_pct}% < 90%`);
  assert.equal(report.holdout.abstention_rate_pct, 100, 'holdout abstention must be 100%');
  assert.equal(report.tuning.abstention_rate_pct, 100, 'tuning abstention must be 100%');
  assert.equal(report.overall.hard_constraint_violations, 0, 'hard-constraint violations must be 0');
  assert.equal(report.overall.meta_route_hits, '2/2');
});

test('"free forever" query triggers honesty notice explaining recurring free without published end date', () => {
  const parsed = parseOutcomeQuery('free forever video editor without watermark');
  assert.equal(parsed.constraints.recurring_free, true);
  assert.equal(parsed.constraints.no_watermark, true);
  assert.ok(parsed.notices.some((n) => /recurring free/i.test(n) && /not a binding provider guarantee/i.test(n)));
});
