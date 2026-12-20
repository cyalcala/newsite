import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '../../..');

const {
  resolveHardClaim,
  hasPositiveProof,
  evaluateHardConstraints,
  calculateAllowanceBottleneck,
  canHttp304RenewAssertion,
  readOffersFile
} = require('../../../src/freebies/offers.cjs');
const { buildDependencyMap, recomputeRestrictionImpact } = require('../../../src/freebies/dependency-map.cjs');

const fixturesDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/offer-decisions.json'), 'utf8'));
const byId = new Map(fixturesDoc.fixtures.map((f: { id: string }) => [f.id, f]));

test('S08-1: 20 one-time credits at 6/clip yields max 3 total and NEVER advertises monthly recurring', () => {
  const f = byId.get('S08-1-one-time-credits') as { pool: { totalCredits: number; costPerOutput: number; resetPeriod: string } };
  const result = calculateAllowanceBottleneck(f.pool);
  assert.equal(result.max_outputs, 3);
  assert.equal(result.is_recurring, false);
  assert.match(result.cadence_label, /one-time/i);
  assert.doesNotMatch(result.cadence_label, /per month/i);

  // Shared pool summing across steps before dividing
  const shared = calculateAllowanceBottleneck({ totalCredits: 20, stepCosts: [4, 6], resetPeriod: 'one_time' });
  assert.equal(shared.max_outputs, 2);
});

test('S08-2: free-to-download GPU model fits local workstation and fails phone-only', () => {
  const f = byId.get('S08-2-free-download-gpu-model') as { offer: unknown };
  const workstation = evaluateHardConstraints(f.offer, null, { no_card: true, works_offline: true, client_use_allowed: true });
  assert.equal(workstation.verdict, 'confirmed');

  const phone = evaluateHardConstraints(f.offer, null, { works_on_android: true, works_without_gpu: true });
  assert.equal(phone.verdict, 'disqualified');
  assert.equal(phone.failed.length, 2);
});

test('S08-3: free transcription preview selling SRT download fails export SRT for free', () => {
  const f = byId.get('S08-3-free-preview-paid-srt') as { offer: unknown };
  const check = evaluateHardConstraints(f.offer, null, { export_format: 'srt', free_export: true });
  assert.equal(check.verdict, 'disqualified');
  assert.ok(check.failed.some((x: { claim: string }) => x.claim === 'export_format:srt'));
});

test('S08-4: free PNG export for personal use fails explicit client-use requirement', () => {
  const f = byId.get('S08-4-free-png-personal-only') as { offer: unknown };
  const personal = evaluateHardConstraints(f.offer, null, { export_format: 'png', no_watermark: true });
  assert.equal(personal.verdict, 'confirmed');

  const client = evaluateHardConstraints(f.offer, null, { export_format: 'png', client_use_allowed: true });
  assert.equal(client.verdict, 'disqualified');
  assert.ok(client.failed.some((x: { claim: string }) => x.claim === 'client_use_allowed'));
});

test('S08-5: plan dropping from 10 to 3 monthly exports surfaces both values, effective date, affected workflows, and fallback', () => {
  const f = byId.get('S08-5-plan-drop-10-to-3') as { change: { stable_id: string; change_type: string; before: Record<string, unknown>; after: Record<string, unknown>; effective_at: string } };
  const depMap = buildDependencyMap({
    activeResources: [
      { stable_id: 'synth:video-host', slug: 'video-host', title: 'Hosted Video Co', access: { class: 'free_tier_limited' }, license: { commercial_use: 'allowed' }, categories: ['video'] },
      { stable_id: 'synth:local-editor', slug: 'local-editor', title: 'Local OSS Editor', access: { class: 'osi_open_source' }, license: { commercial_use: 'allowed' }, categories: ['video'] }
    ],
    paths: [
      {
        id: 'short-video-path',
        title: 'Short Video Export Path',
        requires_commercial_use: true,
        steps: [{ step: 1, title: 'Export clip', stable_id: 'synth:video-host', fallback_stable_id: 'synth:local-editor' }]
      }
    ]
  });
  const impact = recomputeRestrictionImpact(depMap, f.change);
  assert.equal(impact.before.exports_per_month, 10);
  assert.equal(impact.after.exports_per_month, 3);
  assert.equal(impact.effective_at, '2026-12-19T00:00:00Z');
  assert.equal(impact.remediated_paths.length, 1);
  assert.equal(impact.recommended_fallbacks[0].stable_id, 'synth:local-editor');
});

test('S08-6: conflicting user report of new card requirement suspends no_card without stating unverified report as fact', () => {
  const f = byId.get('S08-6-conflicting-user-report-card') as { offer: unknown };
  const resolved = resolveHardClaim(f.offer, null, 'no_card');
  assert.equal(resolved.value, null);
  assert.equal(resolved.status, 'suspended_conflict');
  assert.equal(hasPositiveProof(f.offer, null, 'no_card'), false);

  const check = evaluateHardConstraints(f.offer, null, { no_card: true });
  // Must NOT be confirmed AND must NOT be falsely disqualified as confirmed fact: it is unverified/suspended!
  assert.equal(check.verdict, 'unverified');
  assert.equal(check.unknown[0].status, 'suspended_conflict');
});

test('Positive proof rule: null/omitted values never pass hard claims, and HTTP 304 never renews hands_on_test', () => {
  const sparseOffer = {
    start_gates: { no_card: null, no_account: null },
    export: { no_watermark: null, free_export: null, formats: [] },
    assertions: []
  };
  assert.equal(hasPositiveProof(sparseOffer, null, 'no_card'), false);
  assert.equal(hasPositiveProof(sparseOffer, null, 'no_watermark'), false);
  assert.equal(canHttp304RenewAssertion({ method: 'hands_on_test' }), false);
  assert.equal(canHttp304RenewAssertion({ method: 'pricing_page_read' }), true);
});

test('Repository content/freebies/offers.json validates against offers.schema.json with zero errors', () => {
  const { loadSchemas, validateAgainstSchema } = require('../../../scripts/validate-freebies.cjs');
  const schemasDir = path.join(ROOT, 'docs/freebies/schemas');
  const offersSchema = JSON.parse(fs.readFileSync(path.join(schemasDir, 'offers.schema.json'), 'utf8'));
  const { index } = loadSchemas(schemasDir);
  const offersDoc = readOffersFile(path.join(ROOT, 'content/freebies'));
  const errs = validateAgainstSchema(offersDoc, offersSchema, index, 'offers.json', schemasDir);
  assert.deepEqual(errs, []);
  assert.ok(offersDoc.offers.length >= 25);
});
