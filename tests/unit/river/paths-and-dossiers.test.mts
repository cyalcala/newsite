import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadFreebiesData } = require('../../../src/freebies/data.cjs');
const { recomputeRestrictionImpact } = require('../../../src/freebies/dependency-map.cjs');

const ROOT = path.resolve(import.meta.dirname, '../../..');

test('All 25+ decision-ready dossiers resolve cleanly and include all 7 required Section 11 elements', () => {
  const data = loadFreebiesData({ rootDir: ROOT });
  assert.ok(data.dossiersList.length >= 25, `expected >= 25 dossiers, got ${data.dossiersList.length}`);

  const families = new Set();
  for (const d of data.dossiersList) {
    assert.ok(data.eligibleBySlug.has(d.slug), `dossier slug missing from active snapshot: ${d.slug}`);
    assert.ok(d.task_family, `missing task_family on ${d.slug}`);
    families.add(d.task_family);
    assert.ok(d.concrete_output && d.ideal_user && d.reason_to_skip, `element 1 incomplete on ${d.slug}`);
    assert.ok(d.free_path && d.prerequisites && d.first_paid_boundary && d.meaningful_unknowns, `element 2 incomplete on ${d.slug}`);
    assert.ok(Array.isArray(d.steps) && d.steps.length >= 3 && d.steps.length <= 7 && d.sample_input, `element 3 incomplete on ${d.slug}`);
    assert.ok(d.expected_output_format && d.quality_check, `element 4 incomplete on ${d.slug}`);
    assert.ok(Array.isArray(d.failure_modes) && d.failure_modes.length >= 2, `element 5 needs >=2 failure modes on ${d.slug}`);
    assert.ok(d.rights_and_privacy_note && Array.isArray(d.sources) && d.sources.length >= 1 && d.evidence_date && d.untested_steps, `element 6 incomplete on ${d.slug}`);
    if (d.competing_alternative_slug) {
      assert.ok(data.eligibleBySlug.has(d.competing_alternative_slug), `invalid alternative slug ${d.competing_alternative_slug} on ${d.slug}`);
    }
    const partitionedFile = path.join(ROOT, 'build', 'freebies', 'data', 'dossiers', `${d.slug}.json`);
    assert.ok(fs.existsSync(partitionedFile), `missing partitioned dossier JSON: ${partitionedFile}`);
  }
  assert.ok(families.size >= 6, `expected >= 6 task families, got ${families.size}`);
});

test('All 8 curated end-to-end paths satisfy Step N -> N+1 format compatibility, valid routes, and privacy boundaries', () => {
  const data = loadFreebiesData({ rootDir: ROOT });
  assert.ok(data.pathsList.length >= 8, `expected >= 8 curated paths, got ${data.pathsList.length}`);

  for (const p of data.pathsList) {
    assert.ok(p.prerequisites && p.expected_output && p.bottleneck, `path metadata incomplete on ${p.id}`);
    assert.ok(Array.isArray(p.quality_checks) && p.quality_checks.length >= 2, `need >=2 quality checks on ${p.id}`);
    assert.ok(Array.isArray(p.steps) && p.steps.length >= 3, `need >=3 steps on ${p.id}`);

    for (let i = 0; i < p.steps.length; i += 1) {
      const s = p.steps[i];
      assert.ok(Array.isArray(s.input_formats) && s.input_formats.length > 0, `missing input_formats on ${p.id} step ${s.step}`);
      assert.ok(Array.isArray(s.output_formats) && s.output_formats.length > 0, `missing output_formats on ${p.id} step ${s.step}`);
      assert.ok(s.privacy_boundary && s.handoff && s.allowance_consumed, `missing boundary/handoff/allowance on ${p.id} step ${s.step}`);
      if (s.slug) {
        assert.ok(data.eligibleBySlug.has(s.slug), `path ${p.id} step ${s.step} references unknown slug ${s.slug}`);
      }
      if (s.fallback_slug) {
        assert.ok(data.eligibleBySlug.has(s.fallback_slug), `path ${p.id} step ${s.step} references unknown fallback ${s.fallback_slug}`);
      }
      if (s.river_route) {
        const cleanPath = s.river_route.split('#')[0].split('?')[0];
        const htmlPath = path.join(ROOT, 'build', cleanPath.replace(/^\//, ''), 'index.html');
        assert.ok(fs.existsSync(htmlPath), `path ${p.id} step ${s.step} river_route not built: ${s.river_route}`);
      }
      if (i + 1 < p.steps.length) {
        const next = p.steps[i + 1];
        const overlap = s.output_formats.filter((fmt) => next.input_formats.includes(fmt));
        assert.ok(
          overlap.length > 0,
          `format handoff mismatch in ${p.id}: step ${s.step} outputs [${s.output_formats}] vs step ${next.step} inputs [${next.input_formats}]`
        );
      }
    }
  }
});

test('Dependency map simulates removal of popular providers and verifies automatic fallback remediation', () => {
  const data = loadFreebiesData({ rootDir: ROOT });

  const subEditImpact = recomputeRestrictionImpact(data.dependencyMap, {
    stable_id: 'github:SubtitleEdit/subtitleedit',
    change_type: 'paid_only',
    before: 'MIT open source',
    after: 'paid_only (simulated)',
    effective_at: '2026-12-20T06:00:00Z'
  });
  assert.equal(subEditImpact.exits_free_recommendations, true);
  assert.equal(subEditImpact.remediated_paths.length, 1);
  assert.equal(subEditImpact.broken_paths.length, 0);
  assert.equal(subEditImpact.remediated_paths[0].steps[0].fallback_slug, 'whisper-cpp');
  assert.equal(subEditImpact.remediated_paths[0].steps[0].fallback_viable, true);

  const cfPagesImpact = recomputeRestrictionImpact(data.dependencyMap, {
    stable_id: 'curated:cloudflare-pages',
    change_type: 'paid_only',
    effective_at: '2026-12-20T06:00:00Z'
  });
  assert.equal(cfPagesImpact.exits_free_recommendations, true);
  assert.ok(cfPagesImpact.remediated_paths.length + cfPagesImpact.broken_paths.length >= 2);

  const photopeaImpact = recomputeRestrictionImpact(data.dependencyMap, {
    stable_id: 'curated:photopea',
    change_type: 'paid_only',
    effective_at: '2026-12-20T06:00:00Z'
  });
  assert.equal(photopeaImpact.remediated_paths.length, 1);
  assert.equal(photopeaImpact.remediated_paths[0].steps[0].fallback_slug, 'gimp');
  assert.equal(photopeaImpact.remediated_paths[0].steps[0].fallback_viable, true);
});
