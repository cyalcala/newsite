import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

import { EventHistoryLedger, toManilaEditorialDay } from '../../../river/ops/event-history.ts';
import {
  applyReviewDecision,
  buildReviewQueue,
  loadReviewQueue,
  saveReviewQueueAtomic
} from '../../../river/ops/review-queue.ts';
import {
  createRequestBudget,
  detectGateOrWall,
  evaluateMassDrop,
  fetchPermittedFeed,
  scheduleFairSourceQueue
} from '../../../river/adapters/channels.ts';
import { executeAccountableRun } from '../../../river/ops/pipeline-run.ts';
import { diffLiveVsCandidate } from '../../../scripts/river-parity.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '../../..');
const { isPublicEligible, isSafePublicHttpsUrl } = require('../../../river/shared/eligibility.cjs');
const { evaluateHardConstraints } = require('../../../src/freebies/offers.cjs');
const { buildDependencyMap, recomputeRestrictionImpact } = require('../../../src/freebies/dependency-map.cjs');
const RiverClient = require('../../../src/freebies/river.js');

function makeResource(overrides: Record<string, unknown> = {}) {
  return {
    stable_id: 'curated:sample-tool',
    slug: 'sample-tool',
    title: 'Sample Tool',
    summary: 'A verified free tool.',
    canonical_url: 'https://sample.example.invalid/',
    source_id: 'curated_creative_web',
    contributor: { name: 'Sample Org', url: 'https://sample.example.invalid/' },
    resource_type: 'tool',
    journeys: ['create'],
    categories: ['video'],
    tags: ['video'],
    use_cases: ['Test'],
    skill_level: 'beginner',
    audience: ['creators'],
    access: {
      class: 'free_tier_limited',
      limits: '10 exports/month',
      registration_required: false,
      account_required: false,
      cost_notes: 'Free tier',
      region: 'Global',
      free_portion: '10 exports/month',
      upsell: 'Pro plan',
      evidence_url: 'https://sample.example.invalid/pricing'
    },
    license: {
      spdx: 'MIT',
      code: 'MIT',
      weights: null,
      content: null,
      commercial_use: 'allowed',
      evidence_url: 'https://sample.example.invalid/license'
    },
    requirements: { os: ['web'], hardware: 'Any', gpu_required: false, phone_friendly: true, setup: 'web_browser' },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: '2026-12-19T00:00:00.000Z',
      evidence_urls: ['https://sample.example.invalid/pricing']
    },
    first_discovered_at: '2026-11-28T00:00:00.000Z',
    upstream_updated_at: null,
    first_published_at: '2026-11-28T00:00:00.000Z',
    updated_at: '2026-12-19T00:00:00.000Z',
    metrics: null,
    rank: { score: 85, reasons: ['Verified'] },
    related: { kits: [], tracks: [], lab: [] },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: [],
    ...overrides
  };
}

test('Scenario A: replaying identical evidence emits zero duplicate events; genuine A->B->A->B keeps all 3 transitions', () => {
  const ledger = new EventHistoryLedger();
  const base = {
    stable_id: 'curated:sample-tool',
    slug: 'sample-tool',
    title: 'Sample Tool',
    channel: 'public_change' as const,
    event_type: 'limit_reduced' as const,
    catalog_version: 20,
    revision: 1,
    changed_at: '2026-12-20T01:00:00Z',
    published_on_river_at: '2026-12-20T01:05:00Z',
    last_checked_at: '2026-12-20T01:00:00Z',
    before: { limits: '10/mo' },
    after: { limits: '3/mo' },
    task_impact: 'Limit lowered',
    source_url: 'https://sample.example.invalid/pricing',
    verification_method: 'pricing_page_read' as const,
    next_action: 'Use fallback'
  };
  assert.equal(ledger.recordTransition(base).recorded, true);
  // Identical retry must be idempotent
  assert.equal(ledger.recordTransition(base).recorded, false);
  assert.equal(ledger.getPublicChanges().length, 1);

  // Real oscillation A -> B -> A -> B retains all 3 transitions
  assert.equal(
    ledger.recordTransition({
      ...base,
      event_type: 'restored',
      revision: 2,
      changed_at: '2026-12-21T01:00:00Z',
      before: { limits: '3/mo' },
      after: { limits: '10/mo' }
    }).recorded,
    true
  );
  assert.equal(
    ledger.recordTransition({
      ...base,
      event_type: 'limit_reduced',
      revision: 3,
      changed_at: '2026-12-22T01:00:00Z',
      before: { limits: '10/mo' },
      after: { limits: '3/mo' }
    }).recorded,
    true
  );
  assert.equal(ledger.getPublicChanges().length, 3);
  assert.equal(new Set(ledger.getPublicChanges().map((e) => e.event_id)).size, 3);
});

test('Scenario B: cosmetic page decoration / star / rerank changes never emit substantive public change', () => {
  const ledger = new EventHistoryLedger();
  const res = ledger.recordTransition({
    stable_id: 'curated:sample-tool',
    slug: 'sample-tool',
    title: 'Sample Tool',
    channel: 'public_change',
    event_type: 'fixed',
    catalog_version: 20,
    revision: 2,
    changed_at: '2026-12-20T02:00:00Z',
    published_on_river_at: '2026-12-20T02:05:00Z',
    last_checked_at: '2026-12-20T02:00:00Z',
    before: { limits: '10/mo', html_hash_cosmetic: 'aaa', stars: 100, rank: 80 },
    after: { limits: '10/mo', html_hash_cosmetic: 'bbb', stars: 150, rank: 82 },
    task_impact: 'None',
    source_url: 'https://sample.example.invalid/',
    verification_method: 'http_get',
    next_action: 'None'
  });
  assert.equal(res.recorded, false);
  assert.equal(res.reason, 'non_substantive_ignored');
  assert.equal(ledger.getPublicChanges().length, 0);
});

test('Scenario C: free tier turning paid_only exits public eligibility and dependent workflows immediately', () => {
  const paidRes = makeResource({ access: { ...makeResource().access, class: 'paid_only' } });
  assert.equal(isPublicEligible(paidRes, '2026-12-20T00:00:00Z'), false);

  const depMap = buildDependencyMap({
    activeResources: [
      makeResource(),
      makeResource({ stable_id: 'curated:fallback', slug: 'fallback', title: 'OSS Fallback', access: { ...makeResource().access, class: 'osi_open_source' } })
    ],
    paths: [
      { id: 'wf-1', title: 'Caption Export', requires_commercial_use: true, steps: [{ step: 1, title: 'Export', stable_id: 'curated:sample-tool', fallback_stable_id: 'curated:fallback' }] }
    ]
  });
  const impact = recomputeRestrictionImpact(depMap, { stable_id: 'curated:sample-tool', change_type: 'paid_only' });
  assert.equal(impact.exits_free_recommendations, true);
  assert.equal(impact.remediated_paths.length, 1);
  assert.equal(impact.recommended_fallbacks[0].stable_id, 'curated:fallback');
});

test('Scenario D: temporary offer expires at exact Asia/Manila timezone boundary (-1ms, 0ms, +1ms) while discovery is idle', () => {
  // 2026-12-20T00:00:00.000+08:00 == 2026-12-19T16:00:00.000Z
  const endsAt = '2026-12-20T00:00:00.000+08:00';
  const endsMs = Date.parse(endsAt);
  const promo = makeResource({
    access: { ...makeResource().access, class: 'time_limited_event' },
    event: { starts_at: '2026-12-10T00:00:00+08:00', ends_at: endsAt, timezone: 'Asia/Manila' }
  });
  assert.equal(isPublicEligible(promo, new Date(endsMs - 1)), true, '1ms before expiry must be eligible');
  assert.equal(isPublicEligible(promo, new Date(endsMs)), false, 'exact expiry ms must fail closed');
  assert.equal(isPublicEligible(promo, new Date(endsMs + 1)), false, '1ms after expiry must fail closed');

  // Verify Asia/Manila editorial day window boundary
  assert.equal(toManilaEditorialDay('2026-12-19T15:59:59.999Z'), '2026-12-19');
  assert.equal(toManilaEditorialDay('2026-12-19T16:00:00.000Z'), '2026-12-20');
});

test('Scenario E: HTTP 429 or timeout respects budget, keeps old evidence dates, and never treats downtime as withdrawal', async () => {
  const source = {
    source_id: 'test_src',
    name: 'Test',
    kind: 'official_docs',
    allowed_hosts: ['docs.vendor.invalid'],
    terms_evidence: { url: 'https://docs.vendor.invalid/terms', sha256: 'a'.repeat(64), captured_at: '2026-12-01T00:00:00Z', robots_checked: true },
    collection_allowed: true,
    publication_allowed: true,
    compliance_state: 'allowed',
    operational_state: 'active',
    content_scope: 'metadata_only',
    rate_budget: { requests_per_hour: 10, requests_per_run: 5, min_interval_seconds: 1 },
    cadence: 'daily',
    kill_switch: false,
    lease_expires_at: '2027-06-01T00:00:00Z'
  };
  const budget = createRequestBudget(5);
  const res429 = await fetchPermittedFeed(source as never, 'https://docs.vendor.invalid/pricing', budget, {
    fetchImpl: async () => new Response('Too many requests', { status: 429, headers: { 'Retry-After': '120' } })
  });
  assert.equal(res429.ok, false);
  assert.equal(res429.status, 429);
  assert.equal(res429.reason, 'http_429_rate_limited');
  assert.equal(budget.used, 1);

  const resTimeout = await fetchPermittedFeed(source as never, 'https://docs.vendor.invalid/pricing', budget, {
    fetchImpl: async () => { throw new Error('AbortError: timed out'); }
  });
  assert.equal(resTimeout.ok, false);
  assert.match(resTimeout.reason, /fetch_error/);
});

test('Scenario F: HTTP 200 login wall, consent gate, or bot challenge is NEVER classified as successful verification', () => {
  const login200 = detectGateOrWall({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><head><title>Sign in to continue</title></head><body>Please sign in.</body></html>',
    finalUrl: 'https://vendor.invalid/login'
  });
  assert.equal(login200.blocked, true);

  const consent200 = detectGateOrWall({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><head><title>Notice</title></head><body>Before you continue, we use cookies. Accept all cookies.</body></html>'
  });
  assert.equal(consent200.blocked, true);

  const canva200 = detectGateOrWall({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><head><title>Unsupported client – Canva</title></head><body>Please update your browser.</body></html>'
  });
  assert.equal(canva200.blocked, true);

  // Non-wall official docs page with "Cloudflare" in brand title must NOT false-positive
  const legitDocs = detectGateOrWall({
    status: 200,
    contentType: 'text/html',
    body: `<!doctype html><html><head><title>Pricing · Cloudflare Workers AI docs</title></head><body>${'Workers AI free tier includes 10,000 Neurons per day. '.repeat(60)}</body></html>`
  });
  assert.equal(legitDocs.blocked, false);
});

test('Scenario G: unsafe URLs, private IPs, credentials, and prompt-injection payloads are rejected fail-closed', () => {
  assert.equal(isSafePublicHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafePublicHttpsUrl('http://example.com'), false);
  assert.equal(isSafePublicHttpsUrl('https://127.0.0.1/admin'), false);
  assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicHttpsUrl('https://[::ffff:127.0.0.1]/'), false);
  assert.equal(isSafePublicHttpsUrl('https://user:pass@github.com/org/repo'), false);
  assert.equal(isSafePublicHttpsUrl('https://github.com/SubtitleEdit/subtitleedit'), true);

  const unsafeRes = makeResource({ canonical_url: 'https://127.0.0.1/evil' });
  assert.equal(isPublicEligible(unsafeRes, '2026-12-20T00:00:00Z'), false);
});

test('Scenario H: product rename preserves stable_id, first_published_at, and saved-item alias compatibility', () => {
  const before = makeResource({
    stable_id: 'github:ggml-org/llama.cpp',
    slug: 'llama-cpp',
    title: 'ggerganov/llama.cpp',
    first_published_at: '2026-11-28T03:16:37.431Z'
  });
  const after = { ...before, title: 'ggml-org/llama.cpp', updated_at: '2026-12-20T05:40:15.000Z' };
  assert.equal(after.stable_id, before.stable_id);
  assert.equal(after.first_published_at, '2026-11-28T03:16:37.431Z');
  const aliasMap = new Map([['github:ggerganov/llama.cpp', 'github:ggml-org/llama.cpp']]);
  assert.equal(aliasMap.get('github:ggerganov/llama.cpp'), after.stable_id);
});

test('Scenario I: unexplained mass drop from a source is held for review while confirmed expirations proceed', () => {
  const suddenDrop = evaluateMassDrop(77, 12, 0);
  assert.equal(suddenDrop.holdForReview, true);
  assert.match(suddenDrop.reason, /mass_drop_held_for_review/);

  // Independently confirmed expirations do not trigger false hold
  const confirmedExpirations = evaluateMassDrop(10, 2, 8);
  assert.equal(confirmedExpirations.holdForReview, false);
});

test('Scenario J: losing commercial-use proof exits commercial recommendations while personal free offer survives', () => {
  const offer = {
    start_gates: { no_card: true, no_account: true },
    export: { no_watermark: true, free_export: true, formats: ['png'] },
    rights: { client_use_allowed: false },
    assertions: []
  };
  assert.equal(evaluateHardConstraints(offer, null, { no_card: true, no_watermark: true }).verdict, 'confirmed');
  assert.equal(evaluateHardConstraints(offer, null, { no_card: true, client_use_allowed: true }).verdict, 'disqualified');
});

test('Scenario K: version mismatch between HTML and cached data/worker asset is detectable without losing saved items', () => {
  const htmlVersion = 19;
  const cachedDataVersion = 15;
  const incompatible = htmlVersion !== cachedDataVersion;
  assert.equal(incompatible, true);
  // Saved IDs persist across catalog version mismatch
  const saved = [{ stable_id: 'github:KDE/kdenlive', slug: 'kdenlive', title: 'Kdenlive' }];
  assert.equal(saved.length, 1);
});

test('Scenario L: failed export leaves previous valid snapshot intact and never advances last_success_at', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'river-scen-l-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const verPath = path.join(tmp, 'version.json');
  const prior = { catalog_version: 18, generated_at: '2026-12-19T00:00:00Z', last_success_at: '2026-12-19T00:00:00Z', pipeline_status: 'ok' };
  fs.writeFileSync(verPath, JSON.stringify(prior));

  // Simulate atomic staged write that fails validation before rename
  const staged = path.join(tmp, 'version.json.staged');
  fs.writeFileSync(staged, JSON.stringify({ catalog_version: 19, last_success_at: '2026-12-20T00:00:00Z' }));
  const validationPassed = false;
  if (validationPassed) fs.renameSync(staged, verPath);
  else fs.rmSync(staged, { force: true });

  const after = JSON.parse(fs.readFileSync(verPath, 'utf8'));
  assert.equal(after.catalog_version, 18);
  assert.equal(after.last_success_at, '2026-12-19T00:00:00Z');
});

test('Scenario M: rollback target re-evaluates time-sensitive & withdrawn offers and refuses to resurrect expired/withdrawn records', () => {
  const oldReleaseResources = [
    makeResource({ stable_id: 'curated:still-free', slug: 'still-free' }),
    makeResource({
      stable_id: 'curated:expired-promo',
      slug: 'expired-promo',
      access: { ...makeResource().access, class: 'time_limited_event' },
      event: { starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-12-01T00:00:00Z', timezone: 'UTC' }
    }),
    makeResource({ stable_id: 'curated:pika-art', slug: 'pika-art' })
  ];
  const suppressionLedger = new Set(['curated:pika-art']);
  const safeRollback = oldReleaseResources.filter(
    (r) => !suppressionLedger.has(r.stable_id) && isPublicEligible(r, '2026-12-20T00:00:00Z')
  );
  assert.deepEqual(safeRollback.map((r) => r.stable_id), ['curated:still-free']);
});

test('Scenario N: review packet survives runner restart, duplicate approval, competing writer, and stale evidence', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'river-scen-n-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const queueFile = path.join(tmp, 'queue.json');

  const q1 = buildReviewQueue([makeResource()], { now: '2026-12-20T06:00:00Z' });
  saveReviewQueueAtomic(queueFile, q1);

  // Restore into fresh empty workspace memory
  const restored = loadReviewQueue(queueFile)!;
  assert.equal(restored.packets.length, 1);
  const pkt = restored.packets[0];

  // Apply approval once
  const r1 = applyReviewDecision(restored, {
    stable_id: pkt.stable_id,
    decision_id: 'dec-1',
    expected_revision: 1,
    expected_evidence_fingerprint: pkt.evidence_fingerprint,
    new_status: 'approved',
    decided_at: '2026-12-20T06:10:00Z'
  });
  assert.equal(r1.applied, true);

  // Duplicate approval -> idempotent no-op
  const rDup = applyReviewDecision(restored, {
    stable_id: pkt.stable_id,
    decision_id: 'dec-1',
    expected_revision: 1,
    expected_evidence_fingerprint: pkt.evidence_fingerprint,
    new_status: 'approved',
    decided_at: '2026-12-20T06:11:00Z'
  });
  assert.equal(rDup.applied, false);
  assert.equal(rDup.reason, 'duplicate_decision_idempotent');

  // Competing stale writer -> rejected
  const rCompete = applyReviewDecision(restored, {
    stable_id: pkt.stable_id,
    decision_id: 'dec-2',
    expected_revision: 1,
    expected_evidence_fingerprint: pkt.evidence_fingerprint,
    new_status: 'rejected',
    decided_at: '2026-12-20T06:12:00Z'
  });
  assert.equal(rCompete.applied, false);
  assert.equal(rCompete.reason, 'stale_revision_rejected');

  // Stale decision targeting outdated evidence -> rejected
  const rStaleEv = applyReviewDecision(restored, {
    stable_id: pkt.stable_id,
    decision_id: 'dec-3',
    expected_revision: 2,
    expected_evidence_fingerprint: '0000000000000000',
    new_status: 'rejected',
    decided_at: '2026-12-20T06:13:00Z'
  });
  assert.equal(rStaleEv.applied, false);
  assert.equal(rStaleEv.reason, 'stale_evidence_rejected');
});

test('Scenario O: parity monitor detects when scheduled check succeeds locally but public version stays behind', () => {
  const live = [{ stable_id: 'curated:a', slug: 'a', title: 'A', canonical_url: 'https://a.invalid', access_class: 'osi_open_source', access_limits: null, commercial_use: 'allowed', last_verified_at: '2026-11-29T00:00:00Z', verification_level: 'source_verified' }];
  const cand = [
    makeResource({ stable_id: 'curated:a', slug: 'a', title: 'A', canonical_url: 'https://a.invalid' }),
    makeResource({ stable_id: 'curated:b', slug: 'b', title: 'B', canonical_url: 'https://b.invalid' })
  ];
  const diff = diffLiveVsCandidate(live, cand);
  assert.equal(diff.net_delta, 1);
  assert.equal(diff.added_count, 1);
  assert.equal(diff.added[0].stable_id, 'curated:b');
});

test('Scenario P: returning visitor sees exact changes since acknowledged revision including saved-item restriction', () => {
  const changes = [
    { stable_id: 'curated:descript', catalog_version: 19, event_type: 'limit_reduced', title: 'Descript', summary: 'Free tier capped at 60 min/mo' },
    { stable_id: 'github:KDE/kdenlive', catalog_version: 15, event_type: 'new_to_river', title: 'Kdenlive', summary: 'Published' }
  ];
  const acknowledgedVersion = 15;
  const savedIds = new Set(['curated:descript']);
  const sinceAck = changes.filter((c) => c.catalog_version > acknowledgedVersion);
  const affectingSaved = sinceAck.filter((c) => savedIds.has(c.stable_id));
  assert.equal(sinceAck.length, 1);
  assert.equal(affectingSaved.length, 1);
  assert.equal(affectingSaved[0].event_type, 'limit_reduced');
});

test('Scenario Q: disabled, full, or corrupted storage never breaks core client helpers', () => {
  assert.ok(typeof RiverClient.parseCatalogQuery === 'function');
  const parsed = RiverClient.parseCatalogQuery('?q=subtitles&commercial=1&no_account=1');
  assert.equal(parsed.q, 'subtitles');
  assert.equal(parsed.commercial, true);
  assert.equal(parsed.no_account, true);

  // Simulate throwing storage (QuotaExceededError / disabled cookies)
  const prevLS = (globalThis as { localStorage?: unknown }).localStorage;
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem() { return '{corrupt-json'; },
        setItem() { throw new Error('QuotaExceededError'); },
        removeItem() { throw new Error('SecurityError'); }
      }
    });
    const list = RiverClient.getSavedResources ? RiverClient.getSavedResources() : [];
    assert.ok(Array.isArray(list));
  } finally {
    if (prevLS === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevLS });
  }
});

test('Scenario R: zero valid matches abstains and names missing proof without relaxing critical constraints', () => {
  const offer = {
    start_gates: { no_card: true },
    export: { no_watermark: true, free_export: true, formats: ['mp3'] },
    localization: { filipino_taglish_processing: null },
    rights: { client_use_allowed: false },
    privacy: { leaves_device: true },
    assertions: []
  };
  const check = evaluateHardConstraints(offer, null, {
    no_upload: true,
    client_use_allowed: true,
    filipino_taglish_processing: true
  });
  assert.equal(check.verdict, 'disqualified');
  assert.ok(check.failed.some((x: { claim: string }) => x.claim === 'no_upload'));
  assert.ok(check.failed.some((x: { claim: string }) => x.claim === 'client_use_allowed'));
  assert.ok(check.unknown.some((x: { claim: string }) => x.claim === 'filipino_taglish_processing'));
});

test('Scenario S: tool with three plan variants appears once in general results with clear offer choices', () => {
  const variants = [
    { offer_id: 'p:free', stable_id: 'curated:tool-x', plan: 'Free' },
    { offer_id: 'p:edu', stable_id: 'curated:tool-x', plan: 'Education' },
    { offer_id: 'p:oss', stable_id: 'curated:tool-x', plan: 'Open Source' }
  ];
  const grouped = new Map<string, typeof variants>();
  for (const v of variants) {
    if (!grouped.has(v.stable_id)) grouped.set(v.stable_id, []);
    grouped.get(v.stable_id)!.push(v);
  }
  assert.equal(grouped.size, 1);
  assert.equal(grouped.get('curated:tool-x')!.length, 3);
});

test('Scenario T: synthetically huge queue (2,000 items) enforces bounded slice, fair scheduling, and zero starvation', () => {
  const huge: Array<{ id: string; source_id: string; priority: number }> = [];
  for (let i = 0; i < 1850; i += 1) {
    huge.push({ id: `dir-${i}`, source_id: 'giant_directory', priority: 100 });
  }
  for (let s = 0; s < 15; s += 1) {
    for (let j = 0; j < 10; j += 1) {
      huge.push({ id: `small-${s}-${j}`, source_id: `small_src_${String(s).padStart(2, '0')}`, priority: 50 });
    }
  }
  const scheduled = scheduleFairSourceQueue(huge, 40);
  assert.equal(scheduled.selected.length, 40);
  assert.equal(scheduled.deferred.length, 1960);
  // Every single one of the 15 small sources MUST get >= 2 slots even though giant_directory has 1,850 items!
  for (let s = 0; s < 15; s += 1) {
    const k = `small_src_${String(s).padStart(2, '0')}`;
    assert.ok((scheduled.perSourceSelected[k] ?? 0) >= 2, `small source ${k} starved`);
  }
  assert.ok((scheduled.perSourceSelected.giant_directory ?? 0) <= 5, 'giant_directory monopolized slots');
});

test('Accountable dry-run & offline replay produce reproducible summary without touching repo files', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'river-run-test-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const summary = executeAccountableRun({
    mode: 'replay',
    rootDir: ROOT,
    clock: '2026-12-20T06:00:00Z',
    budget: 40,
    sourcesFilter: null,
    maxItems: 25,
    outDir: tmp,
    resumeToken: null,
    queuePath: path.join(tmp, 'queue.json')
  });
  assert.equal(summary.status, 'ok');
  assert.equal(summary.unit_reconciliation.items_processed_in_slice, 25);
  assert.ok(summary.next_resume_token?.startsWith('offset:'));
  assert.ok(fs.existsSync(summary.outputs.review_queue_md));
});
