import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { reviewDueAt, REVIEW_TTL_DAYS } = require('../shared/eligibility.cjs') as {
  reviewDueAt: (resource: unknown) => string | null;
  REVIEW_TTL_DAYS: Record<string, number>;
};

const DAY_MS = 86_400_000;

export interface SimFaults {
  outageStartDay: number;
  outageDurationDays: number;
  rateLimit429Days: number[];
  permissionChangeDay: number;
  permissionChangeSourceId: string;
  stuckReviewDay: number;
  missedReleaseDay: number;
}

export interface SimulationConfig {
  startIso: string;
  durationDays: number;
  dailyReviewCapacity: number;
  requestCapPerRun: number;
  runsPerDay?: number;
  faults: SimFaults;
}

export interface SimDayRecord {
  day: number;
  date: string;
  due_total: number;
  overdue_count: number;
  completed_reviews: number;
  held_by_permission: number;
  stuck_reviews: number;
  requests_used: number;
  release_published: boolean;
  approved_waiting_release: number;
  events: string[];
}

export interface SimulationReport {
  assumption_disclaimer: string;
  config: SimulationConfig;
  summary: {
    total_resources: number;
    max_overdue_count: number;
    max_overdue_day: number | null;
    end_overdue_count: number;
    recovery_days_after_outage: number | null;
    recovery_days_after_wave: number | null;
    total_reviews_completed: number;
    total_requests_used: number;
    tightest_bottleneck: string;
    approved_waiting_release_peak: number;
    missed_release_detected: boolean;
  };
  days: SimDayRecord[];
}

interface SimItem {
  stable_id: string;
  source_id: string;
  ttl_days: number;
  due_ms: number;
  held: boolean;
  stuck_until_day: number | null;
}

/**
 * Deterministic multi-day cadence simulator (35-day and 95-day horizons).
 * Models 6-hourly local expiry checks, daily review throughput, request caps,
 * 3-day outage, 429 rate limits, source permission changes, stuck reviews, and missed releases.
 */
export function runCadenceSimulation(
  resources: readonly Array<{
    stable_id: string;
    source_id: string;
    access: { class: string };
    verification: { last_verified_at: string };
  }>,
  config: SimulationConfig
): SimulationReport {
  const startMs = Date.parse(config.startIso);
  if (!Number.isFinite(startMs)) throw new Error('Invalid simulation startIso');

  const items: SimItem[] = resources.map((r) => {
    const ttl = REVIEW_TTL_DAYS[r.access.class] ?? 90;
    const dueIso = reviewDueAt(r);
    return {
      stable_id: r.stable_id,
      source_id: r.source_id,
      ttl_days: ttl,
      due_ms: dueIso ? Date.parse(dueIso) : startMs,
      held: false,
      stuck_until_day: null
    };
  });

  const days: SimDayRecord[] = [];
  let maxOverdue = 0;
  let maxOverdueDay: number | null = null;
  let totalCompleted = 0;
  let totalRequests = 0;
  let approvedWaitingRelease = 0;
  let approvedWaitingPeak = 0;
  let missedReleaseDetected = false;
  let outageEndedDay: number | null = null;
  let recoveryAfterOutage: number | null = null;
  let wavePeakedDay: number | null = null;
  let recoveryAfterWave: number | null = null;
  let requestCapHits = 0;
  let reviewCapHits = 0;

  const { faults } = config;
  const outageEnd = faults.outageStartDay + faults.outageDurationDays - 1;
  const rateLimitSet = new Set(faults.rateLimit429Days);

  for (let day = 0; day < config.durationDays; day += 1) {
    const dayMs = startMs + day * DAY_MS;
    const date = new Date(dayMs).toISOString().slice(0, 10);
    const events: string[] = [];

    if (day === faults.permissionChangeDay) {
      let affected = 0;
      for (const it of items) {
        if (it.source_id === faults.permissionChangeSourceId) {
          it.held = true;
          affected += 1;
        }
      }
      events.push(`permission_change_held:${faults.permissionChangeSourceId}(${affected})`);
    }

    if (day === faults.stuckReviewDay) {
      const target = items.find((i) => !i.held && i.stuck_until_day === null);
      if (target) {
        target.stuck_until_day = day + 4;
        events.push(`stuck_review_injected:${target.stable_id}(4d)`);
      }
    }

    const inOutage = day >= faults.outageStartDay && day <= outageEnd;
    if (inOutage) {
      events.push('outage_active_zero_fetches');
    }
    if (day === outageEnd + 1) {
      outageEndedDay = day;
      events.push('outage_recovered');
    }

    const is429 = rateLimitSet.has(day);
    if (is429) events.push('http_429_backoff_half_budget');

    // Candidate due items: anything overdue OR within 10 days ahead (proactive stagger!)
    const eligibleToReview = items
      .filter((it) => !it.held && (it.stuck_until_day === null || day >= it.stuck_until_day))
      .filter((it) => it.due_ms <= dayMs + 10 * DAY_MS)
      .sort((a, b) => a.due_ms - b.due_ms || a.stable_id.localeCompare(b.stable_id));

    const effectiveReqBudget = inOutage
      ? 0
      : is429
        ? Math.floor(config.requestCapPerRun * 0.5)
        : config.requestCapPerRun;
    const maxByReq = Math.floor(effectiveReqBudget / 2); // ~2 requests per review (policy/pricing + verify)
    const maxByEditorial = inOutage ? 0 : config.dailyReviewCapacity;
    const capacity = Math.min(maxByReq, maxByEditorial);

    if (!inOutage && eligibleToReview.length > capacity) {
      if (maxByEditorial <= maxByReq) reviewCapHits += 1;
      else requestCapHits += 1;
    }

    const toComplete = eligibleToReview.slice(0, capacity);
    for (const it of toComplete) {
      it.due_ms = dayMs + it.ttl_days * DAY_MS;
      it.stuck_until_day = null;
    }

    const completed = toComplete.length;
    const reqUsed = completed * 2 + (inOutage ? 0 : 2); // +2 for routine 6h/daily feed health probes
    totalCompleted += completed;
    totalRequests += reqUsed;
    approvedWaitingRelease += completed;

    let releasePublished = false;
    if (day === faults.missedReleaseDay) {
      events.push('missed_release_detected_by_parity_monitor');
      missedReleaseDetected = true;
    } else if (!inOutage && approvedWaitingRelease > 0) {
      releasePublished = true;
      approvedWaitingRelease = 0;
    }
    if (approvedWaitingRelease > approvedWaitingPeak) approvedWaitingPeak = approvedWaitingRelease;

    const overdueNow = items.filter((it) => !it.held && it.due_ms < dayMs).length;
    const dueNow = items.filter((it) => !it.held && it.due_ms <= dayMs + 7 * DAY_MS).length;
    const heldNow = items.filter((it) => it.held).length;
    const stuckNow = items.filter((it) => it.stuck_until_day !== null && day < it.stuck_until_day).length;

    if (overdueNow > maxOverdue) {
      maxOverdue = overdueNow;
      maxOverdueDay = day;
      wavePeakedDay = day;
    }
    if (outageEndedDay !== null && recoveryAfterOutage === null && overdueNow === 0) {
      recoveryAfterOutage = day - outageEndedDay;
    }
    if (wavePeakedDay !== null && day > wavePeakedDay && recoveryAfterWave === null && overdueNow === 0) {
      recoveryAfterWave = day - wavePeakedDay;
    }

    days.push({
      day,
      date,
      due_total: dueNow,
      overdue_count: overdueNow,
      completed_reviews: completed,
      held_by_permission: heldNow,
      stuck_reviews: stuckNow,
      requests_used: reqUsed,
      release_published: releasePublished,
      approved_waiting_release: approvedWaitingRelease,
      events
    });
  }

  const endOverdue = days[days.length - 1]?.overdue_count ?? 0;
  const tightestBottleneck =
    reviewCapHits >= requestCapHits
      ? `editorial_daily_review_capacity (${config.dailyReviewCapacity}/day; saturated on ${reviewCapHits} days)`
      : `outbound_request_budget (${config.requestCapPerRun}/run; saturated on ${requestCapHits} days)`;

  return {
    assumption_disclaimer:
      'SIMULATION ONLY: models queue dynamics under stated capacity, request budget, and injected faults. Ongoing hosted operation remains unverified until real scheduled runs are observed.',
    config,
    summary: {
      total_resources: items.length,
      max_overdue_count: maxOverdue,
      max_overdue_day: maxOverdueDay,
      end_overdue_count: endOverdue,
      recovery_days_after_outage: recoveryAfterOutage,
      recovery_days_after_wave: recoveryAfterWave,
      total_reviews_completed: totalCompleted,
      total_requests_used: totalRequests,
      tightest_bottleneck: tightestBottleneck,
      approved_waiting_release_peak: approvedWaitingPeak,
      missed_release_detected: missedReleaseDetected
    },
    days
  };
}
