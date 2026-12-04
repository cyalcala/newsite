import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { evaluateSourcePolicy } from '../adapters/types.ts';
import type { SourceEntry } from '../shared/types.ts';

export interface ReviewHistory {
  source_id: string;
  reviews: number;
  new_records: number;
  last_reviewed_at: string | null;
}

export interface PlanOptions {
  now: Date | string;
  slots: number;
  requestBudget: number;
  coldDays?: number;
}

export interface PlannedSource {
  source_id: string;
  cost: number;
  forced: boolean;
  score: number;
  yield_estimate: number;
  share: number;
  reasons: string[];
}

export interface DiscoveryPlan {
  generated_at: string;
  slots: number;
  request_budget: number;
  requests_planned: number;
  selected: PlannedSource[];
  deferred: PlannedSource[];
  gated: Array<{ source_id: string; reasons: string[] }>;
}

const DAY_MS = 86_400_000;
const HISTORY_PATH = '.river-local/discovery/history.sqlite';

function invalid(message: string): never {
  throw new Error(`Invalid discovery plan options: ${message}`);
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function compareCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function parseNow(now: Date | string): number {
  const ms = now instanceof Date ? now.getTime() : typeof now === 'string' ? Date.parse(now) : Number.NaN;
  if (!Number.isFinite(ms)) invalid('now must be a parseable date');
  return ms;
}

// Revisit order among forced sources: missing, invalid or future-dated evidence
// sorts first (bad evidence never delays a revisit), then oldest review first.
function historyTimestamp(entry: ReviewHistory | undefined, futureLimitMs: number): number {
  if (!entry || entry.last_reviewed_at == null) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(entry.last_reviewed_at);
  return Number.isFinite(ms) && ms <= futureLimitMs ? ms : Number.NEGATIVE_INFINITY;
}

interface Candidate {
  source_id: string;
  cost: number;
  forced: boolean;
  score: number;
  yield_estimate: number;
  share: number;
  reasons: string[];
}

function toPlanned(candidate: Candidate, extraReasons: string[] = []): PlannedSource {
  return {
    source_id: candidate.source_id,
    cost: candidate.cost,
    forced: candidate.forced,
    score: candidate.score,
    yield_estimate: candidate.yield_estimate,
    share: candidate.share,
    reasons: [...candidate.reasons, ...extraReasons]
  };
}

export function planDiscovery(
  sources: readonly SourceEntry[],
  activeCounts: ReadonlyMap<string, number>,
  history: readonly ReviewHistory[],
  options: PlanOptions
): DiscoveryPlan {
  const slots = options.slots;
  const requestBudget = options.requestBudget;
  const coldDays = options.coldDays ?? 90;
  const nowMs = parseNow(options.now);

  if (!Number.isInteger(slots) || slots < 1 || slots > 51) invalid('slots must be an integer in 1..51');
  if (!Number.isInteger(requestBudget) || requestBudget < 1 || requestBudget > 1000) {
    invalid('requestBudget must be an integer in 1..1000');
  }
  if (!Number.isInteger(coldDays) || coldDays < 1 || coldDays > 365) {
    invalid('coldDays must be an integer in 1..365');
  }

  const seenSources = new Set<string>();
  for (const source of sources) {
    if (seenSources.has(source.source_id)) invalid(`duplicate source_id: ${source.source_id}`);
    seenSources.add(source.source_id);
  }

  const historyBySource = new Map<string, ReviewHistory>();
  for (const entry of history) {
    if (historyBySource.has(entry.source_id)) invalid(`duplicate source_id: ${entry.source_id}`);
    if (!Number.isInteger(entry.reviews) || entry.reviews < 0) {
      invalid(`reviews must be a non-negative integer for ${entry.source_id}`);
    }
    if (!Number.isInteger(entry.new_records) || entry.new_records < 0) {
      invalid(`new_records must be a non-negative integer for ${entry.source_id}`);
    }
    historyBySource.set(entry.source_id, entry);
  }

  let totalActive = 0;
  for (const value of activeCounts.values()) totalActive += value;

  const coldBeforeMs = nowMs - coldDays * DAY_MS;
  const futureLimitMs = nowMs + DAY_MS;
  const candidates: Candidate[] = [];
  const gated: Array<{ source_id: string; reasons: string[] }> = [];

  for (const source of sources) {
    const policy = evaluateSourcePolicy(source, new Date(nowMs));
    const reasons = [...policy.reasons];

    let isGated = !policy.collectionAllowed;
    // evaluateSourcePolicy tracks lease expiry under publication; the formal
    // model treats an expired lease as a hard collection gate as well.
    if (policy.reasons.includes('source_lease_expired')) isGated = true;

    const rawCost = source?.rate_budget?.requests_per_run;
    const validCost = typeof rawCost === 'number' && Number.isInteger(rawCost) && rawCost > 0;
    if (!validCost && !reasons.includes('invalid_request_cost')) reasons.push('invalid_request_cost');
    if (!validCost) isGated = true;
    const cost = typeof rawCost === 'number' ? rawCost : 0;

    if (isGated) {
      gated.push({ source_id: source.source_id, reasons });
      continue;
    }

    const entry = historyBySource.get(source.source_id);
    const reviews = entry?.reviews ?? 0;
    const newRecords = entry?.new_records ?? 0;
    const yieldEstimate = (newRecords + 1) / (reviews + 2);

    const active = activeCounts.get(source.source_id) ?? 0;
    const share = totalActive === 0 ? 0 : active / totalActive;
    const score = round6(yieldEstimate * (1 - share));

    const forcedReasons: string[] = [];
    let forced = false;
    if (!entry) {
      forced = true;
      forcedReasons.push('never_reviewed');
    } else if (entry.last_reviewed_at == null) {
      forced = true;
      forcedReasons.push('invalid_review_timestamp');
    } else {
      const reviewedMs = Date.parse(entry.last_reviewed_at);
      if (!Number.isFinite(reviewedMs)) {
        forced = true;
        forcedReasons.push('invalid_review_timestamp');
      } else if (reviewedMs < coldBeforeMs) {
        forced = true;
        forcedReasons.push('cold_revisit');
      } else if (reviewedMs > futureLimitMs) {
        forced = true;
        forcedReasons.push('invalid_review_timestamp');
      }
    }

    candidates.push({
      source_id: source.source_id,
      cost,
      forced,
      score,
      yield_estimate: yieldEstimate,
      share,
      reasons: forcedReasons
    });
  }

  candidates.sort((a, b) => {
    if (a.forced !== b.forced) return a.forced ? -1 : 1;
    if (a.forced) {
      const at = historyTimestamp(historyBySource.get(a.source_id), futureLimitMs);
      const bt = historyTimestamp(historyBySource.get(b.source_id), futureLimitMs);
      if (at !== bt) return at < bt ? -1 : 1;
      return compareCodePoint(a.source_id, b.source_id);
    }
    if (a.score !== b.score) return b.score - a.score;
    return compareCodePoint(a.source_id, b.source_id);
  });

  gated.sort((a, b) => compareCodePoint(a.source_id, b.source_id));

  let slotsLeft = slots;
  let budgetLeft = requestBudget;
  let requestsPlanned = 0;
  const selected: PlannedSource[] = [];
  const deferred: PlannedSource[] = [];

  for (const candidate of candidates) {
    if (slotsLeft > 0 && candidate.cost <= budgetLeft) {
      selected.push(toPlanned(candidate));
      slotsLeft -= 1;
      budgetLeft -= candidate.cost;
      requestsPlanned += candidate.cost;
    } else {
      deferred.push(toPlanned(candidate, [slotsLeft > 0 ? 'over_budget' : 'no_slot']));
    }
  }

  return {
    generated_at: new Date(nowMs).toISOString(),
    slots,
    request_budget: requestBudget,
    requests_planned: requestsPlanned,
    selected,
    deferred,
    gated
  };
}

export function openReviewHistory(path: string): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(
    `CREATE TABLE IF NOT EXISTS discovery_reviews(
       source_id TEXT NOT NULL,
       reviewed_at TEXT NOT NULL,
       new_records INTEGER NOT NULL CHECK(new_records >= 0),
       PRIMARY KEY(source_id, reviewed_at)
     )`
  );
  return db;
}

export function recordReview(
  db: DatabaseSync,
  sourceId: string,
  reviewedAtIso: string,
  newRecords: number
): void {
  if (typeof sourceId !== 'string' || sourceId.length === 0) {
    throw new Error('Invalid review: source_id must be a non-empty string');
  }
  if (typeof reviewedAtIso !== 'string' || !Number.isFinite(Date.parse(reviewedAtIso))) {
    throw new Error('Invalid review: reviewed_at must be an ISO timestamp');
  }
  if (!Number.isInteger(newRecords) || newRecords < 0) {
    throw new Error('Invalid review: new_records must be a non-negative integer');
  }
  // Normalise so MAX(reviewed_at) in loadReviewHistory is a true chronological max.
  const normalized = new Date(Date.parse(reviewedAtIso)).toISOString();
  db.prepare(
    'INSERT INTO discovery_reviews(source_id, reviewed_at, new_records) VALUES (?, ?, ?)'
  ).run(sourceId, normalized, newRecords);
}

export function loadReviewHistory(db: DatabaseSync): ReviewHistory[] {
  const rows = db
    .prepare(
      `SELECT source_id,
              COUNT(*) AS reviews,
              SUM(new_records) AS new_records,
              MAX(reviewed_at) AS last_reviewed_at
         FROM discovery_reviews
        GROUP BY source_id
        ORDER BY source_id`
    )
    .all() as Array<{
      source_id: string;
      reviews: number;
      new_records: number;
      last_reviewed_at: string | null;
    }>;

  return rows.map(row => ({
    source_id: row.source_id,
    reviews: Number(row.reviews),
    new_records: Number(row.new_records),
    last_reviewed_at: row.last_reviewed_at ?? null
  }));
}

function numberFlag(args: readonly string[], name: string, fallback: number): number {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  // Invalid flag values are passed through so planDiscovery rejects them (fail closed).
  return Number(args[index + 1]);
}

function main(): void {
  const args = process.argv.slice(2);

  if (args[0] === '--record') {
    const sourceId = args[1];
    const newRecords = Number(args[2]);
    if (!sourceId || args[2] === undefined) {
      throw new Error('Usage: --record <source_id> <new_records>');
    }
    const db = openReviewHistory(HISTORY_PATH);
    try {
      recordReview(db, sourceId, new Date().toISOString(), newRecords);
    } finally {
      db.close();
    }
    console.log(JSON.stringify({ status: 'recorded', source_id: sourceId, new_records: newRecords }, null, 2));
    return;
  }

  const registry = JSON.parse(readFileSync('content/freebies/sources.registry.json', 'utf8')) as {
    sources: SourceEntry[];
  };
  const snapshot = JSON.parse(readFileSync('data/freebies/catalog.snapshot.json', 'utf8')) as {
    resources: Array<{ source_id: string }>;
  };

  const activeCounts = new Map<string, number>();
  for (const resource of snapshot.resources) {
    activeCounts.set(resource.source_id, (activeCounts.get(resource.source_id) ?? 0) + 1);
  }

  const db = openReviewHistory(HISTORY_PATH);
  let history: ReviewHistory[];
  try {
    history = loadReviewHistory(db);
  } finally {
    db.close();
  }

  const plan = planDiscovery(registry.sources, activeCounts, history, {
    now: new Date(),
    slots: numberFlag(args, '--slots', 5),
    requestBudget: numberFlag(args, '--budget', 40)
  });

  console.log(JSON.stringify(plan, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
