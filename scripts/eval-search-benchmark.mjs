#!/usr/bin/env node
/**
 * Evaluates River Compass outcome-search quality and latency against the 64-query
 * labeled benchmark (42 tuning + 22 holdout) and a 10x in-memory synthetic catalog.
 * Synthetic records are NEVER written to deployable build/ assets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildCompassData } from './compass-data.mjs';
import { runOutcomeSearch } from '../src/freebies/tools/public/outcome-search.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const { loadFreebiesData } = require('../src/freebies/data.cjs');

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
}

export function evaluateBenchmark() {
  const data = loadFreebiesData({ rootDir: ROOT });
  const compass = buildCompassData(data);
  const bench = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/search-benchmark-64.json'), 'utf8'));

  const splits = { tuning: [], holdout: [] };
  const details = [];
  const latencies1x = [];

  for (const q of bench.queries) {
    const t0 = performance.now();
    const out = runOutcomeSearch(compass.items, q.query, { asOf: compass.asOf, synonyms: compass.synonyms });
    latencies1x.push(performance.now() - t0);

    const top3Ids = out.results.slice(0, 3).map((r) => r.stable_id);
    const allResultIds = out.results.map((r) => r.stable_id);
    const disqualifierHits = allResultIds.filter((id) => (q.disqualifiers || []).includes(id));

    let passed = false;
    if (q.expect_mode === 'saved_changes_route') {
      passed = out.mode === 'saved_changes_route';
    } else if (q.expect_mode === 'abstained') {
      passed = out.mode === 'abstained' && out.results.length === 0;
    } else {
      const hitTop3 = top3Ids.some((id) => (q.acceptable_ids || []).includes(id));
      passed = out.mode === 'confirmed_matches' && hitTop3 && disqualifierHits.length === 0;
    }

    const row = {
      id: q.id,
      split: q.split,
      query: q.query,
      expect_mode: q.expect_mode,
      actual_mode: out.mode,
      top3: top3Ids,
      disqualifier_hits: disqualifierHits,
      passed,
      notices: out.notices
    };
    splits[q.split].push(row);
    details.push(row);
  }

  // Build 10x synthetic catalog strictly in memory (never written to build/)
  const synthetic10x = [];
  for (let rep = 0; rep < 10; rep += 1) {
    for (const it of compass.items) {
      synthetic10x.push(
        rep === 0
          ? it
          : { ...it, stable_id: `${it.stable_id}#synth${rep}`, slug: `${it.slug}-synth-${rep}` }
      );
    }
  }
  const latencies10x = [];
  for (const q of bench.queries) {
    const t0 = performance.now();
    runOutcomeSearch(synthetic10x, q.query, { asOf: compass.asOf, synonyms: compass.synonyms });
    latencies10x.push(performance.now() - t0);
  }

  function summarizeSplit(rows) {
    const answerable = rows.filter((r) => r.expect_mode === 'confirmed_matches');
    const answerableHits = answerable.filter((r) => r.passed);
    const unanswerable = rows.filter((r) => r.expect_mode === 'abstained');
    const abstentionHits = unanswerable.filter((r) => r.passed);
    const meta = rows.filter((r) => r.expect_mode === 'saved_changes_route');
    const metaHits = meta.filter((r) => r.passed);
    const violations = rows.reduce((acc, r) => acc + r.disqualifier_hits.length, 0);

    return {
      total_queries: rows.length,
      answerable_denominator: answerable.length,
      top3_useful_hits: answerableHits.length,
      top3_useful_rate_pct: answerable.length ? Math.round((answerableHits.length / answerable.length) * 1000) / 10 : 100,
      unanswerable_denominator: unanswerable.length,
      correct_abstentions: abstentionHits.length,
      abstention_rate_pct: unanswerable.length ? Math.round((abstentionHits.length / unanswerable.length) * 1000) / 10 : 100,
      meta_route_hits: `${metaHits.length}/${meta.length}`,
      hard_constraint_violations: violations,
      coverage_pct: Math.round(((answerable.length + meta.length) / rows.length) * 1000) / 10,
      failed_ids: rows.filter((r) => !r.passed).map((r) => ({ id: r.id, query: r.query, actual_mode: r.actual_mode, top3: r.top3, disqualifiers: r.disqualifier_hits }))
    };
  }

  return {
    evaluated_at: new Date().toISOString(),
    catalog_size_1x: compass.items.length,
    catalog_size_10x_in_memory: synthetic10x.length,
    tuning: summarizeSplit(splits.tuning),
    holdout: summarizeSplit(splits.holdout),
    overall: summarizeSplit(details),
    latency_ms: {
      catalog_1x: { p50: percentile(latencies1x, 50), p95: percentile(latencies1x, 95), max: percentile(latencies1x, 100) },
      catalog_10x: { p50: percentile(latencies10x, 50), p95: percentile(latencies10x, 95), max: percentile(latencies10x, 100) }
    },
    details
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = evaluateBenchmark();
  const outDir = path.join(ROOT, 'docs/freebies/reports');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'search-benchmark-2026-12-20.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({
    catalog_size_1x: report.catalog_size_1x,
    catalog_size_10x: report.catalog_size_10x_in_memory,
    tuning: report.tuning,
    holdout: report.holdout,
    overall: report.overall,
    latency_ms: report.latency_ms
  }, null, 2));
}
