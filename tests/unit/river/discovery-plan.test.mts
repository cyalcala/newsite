import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  loadReviewHistory,
  openReviewHistory,
  planDiscovery,
  recordReview
} from '../../../river/discovery/plan.ts';
import type {
  DiscoveryPlan,
  PlannedSource,
  ReviewHistory
} from '../../../river/discovery/plan.ts';
import type { OperationalState, SourceEntry } from '../../../river/shared/types.ts';

const NOW = '2026-12-07T00:00:00Z';
const NOW_MS = Date.parse(NOW);
const DAY_MS = 86_400_000;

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

const rng = mulberry32(0x5eed1234);
const randInt = (min: number, max: number): number => Math.floor(rng() * (max - min + 1)) + min;
const pick = <T>(values: readonly T[]): T => values[Math.floor(rng() * values.length)];

function makeSource(id: string, overrides: Partial<SourceEntry> = {}): SourceEntry {
  const base: SourceEntry = {
    source_id: id,
    name: id,
    kind: 'other_allowlisted',
    allowed_hosts: ['example.com'],
    terms_evidence: {
      url: 'https://example.com/terms',
      sha256: '0'.repeat(64),
      captured_at: NOW,
      robots_checked: true
    },
    collection_allowed: true,
    publication_allowed: true,
    compliance_state: 'allowed',
    operational_state: 'active',
    content_scope: 'metadata_only',
    rate_budget: { requests_per_hour: 20, requests_per_run: 5 },
    cadence: 'weekly',
    kill_switch: false,
    lease_expires_at: '2027-05-27T00:00:00Z'
  };
  return {
    ...base,
    ...overrides,
    rate_budget: { ...base.rate_budget, ...(overrides.rate_budget ?? {}) }
  };
}

const OPERATIONAL_STATES: readonly OperationalState[] = [
  'candidate',
  'shadow',
  'active',
  'review_due',
  'degraded',
  'quarantined',
  'paused',
  'retired'
];

function randomSource(index: number): SourceEntry {
  const leaseRoll = rng();
  const lease =
    leaseRoll < 0.15
      ? '2025-01-01T00:00:00Z'
      : leaseRoll < 0.22
        ? 'not-a-date'
        : '2027-05-27T00:00:00Z';
  const costRoll = rng();
  const cost = costRoll < 0.1 ? pick([0, -1, 1.5, 2.5]) : randInt(1, 15);
  return makeSource(`s${String(index).padStart(2, '0')}`, {
    kill_switch: rng() < 0.12,
    opt_out: rng() < 0.12,
    collection_allowed: rng() >= 0.12,
    operational_state: rng() < 0.6 ? 'active' : pick(OPERATIONAL_STATES),
    lease_expires_at: lease,
    rate_budget: { requests_per_hour: randInt(1, 100), requests_per_run: cost }
  });
}

function randomHistory(sourceId: string): ReviewHistory {
  const roll = rng();
  let lastReviewedAt: string | null;
  if (roll < 0.1) lastReviewedAt = null;
  else if (roll < 0.2) lastReviewedAt = pick(['not-a-date', '', '2026-13-45T99:99:99Z']);
  else lastReviewedAt = new Date(NOW_MS + randInt(-400, 400) * DAY_MS).toISOString();
  return {
    source_id: sourceId,
    reviews: randInt(0, 20),
    new_records: randInt(0, 50),
    last_reviewed_at: lastReviewedAt
  };
}

function compareCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function historyTimestamp(entry: ReviewHistory | undefined): number {
  if (!entry || entry.last_reviewed_at == null) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(entry.last_reviewed_at);
  const futureLimit = Date.parse(NOW) + 86_400_000;
  return Number.isFinite(ms) && ms <= futureLimit ? ms : Number.NEGATIVE_INFINITY;
}

function orderedBefore(
  a: PlannedSource,
  b: PlannedSource,
  history: ReadonlyMap<string, ReviewHistory>
): number {
  if (a.forced !== b.forced) return a.forced ? -1 : 1;
  if (a.forced) {
    const at = historyTimestamp(history.get(a.source_id));
    const bt = historyTimestamp(history.get(b.source_id));
    if (at !== bt) return at < bt ? -1 : 1;
    return compareCodePoint(a.source_id, b.source_id);
  }
  if (a.score !== b.score) return b.score - a.score;
  return compareCodePoint(a.source_id, b.source_id);
}

function shuffle<T>(values: readonly T[]): T[] {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function findPlanned(plan: DiscoveryPlan, sourceId: string): PlannedSource | undefined {
  return [...plan.selected, ...plan.deferred].find(entry => entry.source_id === sourceId);
}

test('randomized planner invariants (>=300 cases)', () => {
  const cases = 320;
  for (let index = 0; index < cases; index += 1) {
    const count = randInt(0, 12);
    const sources: SourceEntry[] = [];
    for (let i = 0; i < count; i += 1) sources.push(randomSource(i));

    const history: ReviewHistory[] = [];
    for (const source of sources) {
      if (rng() < 0.6) history.push(randomHistory(source.source_id));
    }

    const activeCounts = new Map<string, number>();
    const zeroShare = rng() < 0.1;
    for (const source of sources) {
      activeCounts.set(source.source_id, zeroShare ? 0 : randInt(0, 30));
    }
    if (rng() < 0.2) activeCounts.set('extra-source', randInt(0, 10));

    const options = {
      now: NOW,
      slots: randInt(1, 12),
      requestBudget: randInt(1, 120),
      coldDays: rng() < 0.5 ? undefined : randInt(1, 365)
    };

    const plan = planDiscovery(sources, activeCounts, history, options);
    const label = `case ${index}`;

    assert.ok(plan.selected.length <= options.slots, `${label}: selected exceeds slots`);
    assert.ok(
      plan.requests_planned <= options.requestBudget,
      `${label}: requests exceed budget`
    );
    assert.equal(
      plan.requests_planned,
      plan.selected.reduce((sum, entry) => sum + entry.cost, 0),
      `${label}: requests_planned mismatch`
    );

    // Greedy maximality: with a slot still free, nothing deferred would have fit.
    if (plan.selected.length < options.slots) {
      for (const entry of plan.deferred) {
        assert.ok(
          entry.cost > options.requestBudget - plan.requests_planned,
          `${label}: deferred ${entry.source_id} would have fit`
        );
      }
    }
    assert.equal(
      plan.selected.length + plan.deferred.length + plan.gated.length,
      sources.length,
      `${label}: sources lost or duplicated`
    );

    const gatedIds = new Set(plan.gated.map(entry => entry.source_id));
    for (const entry of plan.selected) {
      assert.ok(!gatedIds.has(entry.source_id), `${label}: gated source selected`);
    }

    for (let i = 0; i + 1 < plan.selected.length; i += 1) {
      assert.ok(
        orderedBefore(plan.selected[i], plan.selected[i + 1], new Map(history.map(h => [h.source_id, h]))) < 0,
        `${label}: selected is not ordered`
      );
    }

    let seenNonForced = false;
    for (const entry of plan.selected) {
      if (!entry.forced) seenNonForced = true;
      else assert.ok(!seenNonForced, `${label}: forced source after non-forced`);
    }

    const shuffled = planDiscovery(
      shuffle(sources),
      activeCounts,
      shuffle(history),
      options
    );
    assert.deepEqual(shuffled, plan, `${label}: non-deterministic under shuffle`);
  }
});

test('hard gates never select kill switch, opt out, or expired lease', () => {
  const sources = [
    makeSource('kill', { kill_switch: true }),
    makeSource('opt', { opt_out: true }),
    makeSource('lease', { lease_expires_at: '2026-01-01T00:00:00Z' }),
    makeSource('ok')
  ];
  const history: ReviewHistory[] = [
    { source_id: 'kill', reviews: 1, new_records: 100, last_reviewed_at: '2026-12-01T00:00:00Z' },
    { source_id: 'opt', reviews: 1, new_records: 100, last_reviewed_at: '2026-12-01T00:00:00Z' },
    { source_id: 'lease', reviews: 1, new_records: 100, last_reviewed_at: '2026-12-01T00:00:00Z' }
  ];
  const plan = planDiscovery(sources, new Map(), history, {
    now: NOW,
    slots: 5,
    requestBudget: 100
  });
  const selectedIds = plan.selected.map(entry => entry.source_id);
  const gatedIds = plan.gated.map(entry => entry.source_id);

  assert.ok(!selectedIds.includes('kill'));
  assert.ok(!selectedIds.includes('opt'));
  assert.ok(!selectedIds.includes('lease'));
  assert.ok(gatedIds.includes('kill'));
  assert.ok(gatedIds.includes('opt'));
  assert.ok(gatedIds.includes('lease'));
});

test('missing history is forced', () => {
  const plan = planDiscovery([makeSource('a')], new Map(), [], {
    now: NOW,
    slots: 5,
    requestBudget: 10
  });
  const entry = findPlanned(plan, 'a');
  assert.ok(entry);
  assert.equal(entry.forced, true);
  assert.ok(entry.reasons.includes('never_reviewed'));
});

test('future-dated last review is forced', () => {
  const history: ReviewHistory[] = [
    { source_id: 'a', reviews: 3, new_records: 1, last_reviewed_at: '2026-12-10T00:00:00Z' }
  ];
  const plan = planDiscovery([makeSource('a')], new Map(), history, {
    now: NOW,
    slots: 5,
    requestBudget: 10
  });
  const entry = findPlanned(plan, 'a');
  assert.ok(entry);
  assert.equal(entry.forced, true);
  assert.ok(entry.reasons.includes('invalid_review_timestamp'));
});

test('increasing a source share never increases its score', () => {
  const sources = [makeSource('a'), makeSource('b')];
  const history: ReviewHistory[] = [
    { source_id: 'a', reviews: 5, new_records: 2, last_reviewed_at: '2026-12-01T00:00:00Z' }
  ];
  const lowShare = planDiscovery(
    sources,
    new Map([
      ['a', 1],
      ['b', 9]
    ]),
    history,
    { now: NOW, slots: 5, requestBudget: 20 }
  );
  const highShare = planDiscovery(
    sources,
    new Map([
      ['a', 5],
      ['b', 5]
    ]),
    history,
    { now: NOW, slots: 5, requestBudget: 20 }
  );
  const low = findPlanned(lowShare, 'a');
  const high = findPlanned(highShare, 'a');
  assert.ok(low);
  assert.ok(high);
  assert.ok(high.share > low.share);
  assert.ok(high.score <= low.score);
});

test('invalid options and duplicate ids throw', () => {
  const valid = { now: NOW, slots: 5, requestBudget: 40 };
  const invalidOptions = [
    { ...valid, slots: 0 },
    { ...valid, slots: 52 },
    { ...valid, slots: 1.5 },
    { ...valid, slots: Number.NaN },
    { ...valid, requestBudget: 0 },
    { ...valid, requestBudget: 1001 },
    { ...valid, requestBudget: 2.5 },
    { ...valid, coldDays: 0 },
    { ...valid, coldDays: 366 },
    { ...valid, coldDays: 1.5 },
    { ...valid, now: 'not-a-date' }
  ];
  for (const options of invalidOptions) {
    assert.throws(
      () => planDiscovery([], new Map(), [], options),
      /Invalid discovery plan options/
    );
  }

  assert.throws(
    () => planDiscovery([makeSource('dup'), makeSource('dup')], new Map(), [], valid),
    /duplicate source_id/
  );
  assert.throws(
    () =>
      planDiscovery(
        [],
        new Map(),
        [
          { source_id: 'dup', reviews: 1, new_records: 0, last_reviewed_at: null },
          { source_id: 'dup', reviews: 2, new_records: 0, last_reviewed_at: null }
        ],
        valid
      ),
    /duplicate source_id/
  );
  assert.throws(
    () =>
      planDiscovery(
        [],
        new Map(),
        [{ source_id: 'neg', reviews: -1, new_records: 0, last_reviewed_at: null }],
        valid
      ),
    /Invalid discovery plan options/
  );
  assert.throws(
    () =>
      planDiscovery(
        [],
        new Map(),
        [{ source_id: 'frac', reviews: 1, new_records: 1.5, last_reviewed_at: null }],
        valid
      ),
    /Invalid discovery plan options/
  );
});

test('review history sqlite checkpoint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'river-discovery-'));
  const file = join(dir, 'history.sqlite');
  try {
    const db = openReviewHistory(file);
    try {
      recordReview(db, 'a', '2026-12-01T00:00:00Z', 2);
      recordReview(db, 'a', '2026-12-02T08:00:00+08:00', 3);
      // Non-UTC offsets are normalised so MAX() stays chronological.
      recordReview(db, 'a', '2026-12-01T23:30:00-01:00', 0);
      recordReview(db, 'b', '2026-12-03T00:00:00Z', 0);

      assert.deepEqual(loadReviewHistory(db), [
        { source_id: 'a', reviews: 3, new_records: 5, last_reviewed_at: '2026-12-02T00:30:00.000Z' },
        { source_id: 'b', reviews: 1, new_records: 0, last_reviewed_at: '2026-12-03T00:00:00.000Z' }
      ]);

      assert.throws(
        () => recordReview(db, 'c', '2026-12-04T00:00:00Z', -1),
        /new_records/
      );
      assert.throws(
        () => recordReview(db, 'c', '2026-12-04T00:00:00Z', 1.5),
        /new_records/
      );
      assert.throws(() => recordReview(db, 'c', 'not-a-date', 1), /reviewed_at/);
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('real registry plan is deterministic and selects forced sources', () => {
  const registry = JSON.parse(
    readFileSync('content/freebies/sources.registry.json', 'utf8')
  ) as { sources: SourceEntry[] };

  const first = planDiscovery(registry.sources, new Map(), [], {
    now: NOW,
    slots: 5,
    requestBudget: 40
  });
  const second = planDiscovery(registry.sources, new Map(), [], {
    now: NOW,
    slots: 5,
    requestBudget: 40
  });

  assert.equal(first.selected.length, 5);
  assert.ok(first.selected.every(entry => entry.forced));
  assert.ok(first.requests_planned <= 40);
  assert.deepEqual(second, first);
});

test('future-dated evidence sorts ahead of an old cold revisit', () => {
  const history: ReviewHistory[] = [
    { source_id: 'a', reviews: 1, new_records: 0, last_reviewed_at: '2026-01-01T00:00:00Z' },
    { source_id: 'b', reviews: 1, new_records: 0, last_reviewed_at: '2030-01-01T00:00:00Z' }
  ];
  const plan = planDiscovery([makeSource('a'), makeSource('b')], new Map(), history, {
    now: NOW,
    slots: 1,
    requestBudget: 100
  });
  assert.deepEqual(plan.selected.map(entry => entry.source_id), ['b']);
});

test('Laplace yield estimate and diversity-weighted score are exact', () => {
  const history: ReviewHistory[] = [
    { source_id: 'a', reviews: 3, new_records: 1, last_reviewed_at: '2026-12-01T00:00:00Z' }
  ];
  const counts = new Map([['a', 1], ['b', 3]]);
  const plan = planDiscovery([makeSource('a'), makeSource('b')], counts, history, {
    now: NOW,
    slots: 5,
    requestBudget: 100
  });
  const a = findPlanned(plan, 'a');
  const b = findPlanned(plan, 'b');
  assert.ok(a && b);
  assert.equal(a.forced, false);
  assert.equal(a.yield_estimate, 0.4); // (1 + 1) / (3 + 2)
  assert.equal(a.share, 0.25);
  assert.equal(a.score, 0.3); // 0.4 * (1 - 0.25)
  assert.equal(b.yield_estimate, 0.5); // (0 + 1) / (0 + 2), never reviewed
  assert.equal(b.score, 0.125); // 0.5 * (1 - 0.75)
});
