import { setTimeout as delay } from 'node:timers/promises';

export type RateBudgetCheck =
  | { ok: true; requestsPerHour: number; requestsPerRun: number; minIntervalMs: number }
  | { ok: false; reason: string };

/**
 * Validate a registry rate budget. Fails closed: a malformed budget blocks collection
 * instead of silently falling back to unbounded or default behaviour (RIVER-MATH-08).
 */
export function validateRateBudget(budget: unknown): RateBudgetCheck {
  if (!budget || typeof budget !== 'object') return { ok: false, reason: 'invalid_rate_budget:rate_budget' };
  const b = budget as Record<string, unknown>;
  const hour = b.requests_per_hour;
  const run = b.requests_per_run;
  const interval = b.min_interval_seconds;
  if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < 1 || hour > 10_000) {
    return { ok: false, reason: 'invalid_rate_budget:requests_per_hour' };
  }
  if (typeof run !== 'number' || !Number.isInteger(run) || run < 1 || run > hour) {
    return { ok: false, reason: 'invalid_rate_budget:requests_per_run' };
  }
  if (typeof interval !== 'number' || !Number.isFinite(interval) || interval < 0 || interval > 3600) {
    return { ok: false, reason: 'invalid_rate_budget:min_interval_seconds' };
  }
  return { ok: true, requestsPerHour: hour, requestsPerRun: run, minIntervalMs: Math.round(interval * 1000) };
}

/** Returns a hook that spaces consecutive request starts at least `minIntervalMs` apart. */
export function createRequestSpacer(
  minIntervalMs: number,
  sleepFn: (ms: number) => Promise<void> = (ms) => delay(ms).then(() => undefined),
  nowFn: () => number = Date.now
): () => Promise<void> {
  let lastStart: number | null = null;
  return async function beforeRequest(): Promise<void> {
    if (lastStart !== null) {
      const wait = Math.max(0, minIntervalMs - (nowFn() - lastStart));
      if (wait > 0) await sleepFn(wait);
    }
    lastStart = nowFn();
  };
}
