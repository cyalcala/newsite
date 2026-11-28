import type {
  AccessClass,
  ResourceMetrics,
  ResourceRank,
  VerificationLevel
} from '../shared/types.ts';

export interface MomentumHistoryPoint {
  observed_at: string;
  stars?: number | null;
  forks?: number | null;
  release_count?: number;
}

export interface MomentumResult {
  momentum_score: number | null;
  momentum_window_days: number | null;
  reason: string;
}

export interface RubricBreakdown {
  usefulness: number; // max 25
  credibility: number; // max 15
  documentation: number; // max 15
  genuine_free_access: number; // max 15
  maintenance: number; // max 10
  ease_of_adoption: number; // max 10
  license_clarity: number; // max 5
  distinctiveness: number; // max 5
  total: number; // 0..100
}

export function computeMomentum(
  metrics: Partial<ResourceMetrics> | null | undefined,
  history: readonly MomentumHistoryPoint[] | null | undefined,
  now: Date | string = new Date()
): MomentumResult {
  if (!history || history.length < 2) {
    return {
      momentum_score: null,
      momentum_window_days: null,
      reason: 'insufficient_momentum_evidence'
    };
  }

  const parsed = history
    .map((h) => ({ ...h, ms: Date.parse(h.observed_at) }))
    .filter((h) => Number.isFinite(h.ms))
    .sort((a, b) => a.ms - b.ms);

  if (parsed.length < 2) {
    return {
      momentum_score: null,
      momentum_window_days: null,
      reason: 'insufficient_momentum_evidence'
    };
  }

  const first = parsed[0];
  const last = parsed[parsed.length - 1];
  const windowDays = Math.floor((last.ms - first.ms) / 86_400_000);
  if (windowDays < 1) {
    return {
      momentum_score: null,
      momentum_window_days: null,
      reason: 'insufficient_momentum_window'
    };
  }

  const nowMs = typeof now === 'string' ? Date.parse(now) : now.getTime();
  const pushMs = metrics?.last_push_at ? Date.parse(metrics.last_push_at) : NaN;
  const recentPush =
    Number.isFinite(nowMs) &&
    Number.isFinite(pushMs) &&
    nowMs - pushMs <= 30 * 86_400_000 &&
    pushMs <= nowMs + 86_400_000;

  const forkDelta =
    typeof first.forks === 'number' &&
    typeof last.forks === 'number' &&
    Number.isFinite(first.forks) &&
    Number.isFinite(last.forks)
      ? Math.max(0, last.forks - first.forks)
      : 0;
  const releaseDelta = parsed.reduce((acc, pt) => {
    const rc =
      typeof pt.release_count === 'number' && Number.isFinite(pt.release_count)
        ? Math.max(0, pt.release_count)
        : 0;
    return acc + rc;
  }, 0);

  // Never compute momentum solely from raw stars without corroborating activity evidence.
  if (!recentPush && forkDelta === 0 && releaseDelta === 0) {
    return {
      momentum_score: null,
      momentum_window_days: null,
      reason: 'stars_only_insufficient_evidence'
    };
  }

  const starDelta =
    typeof first.stars === 'number' &&
    typeof last.stars === 'number' &&
    Number.isFinite(first.stars) &&
    Number.isFinite(last.stars)
      ? Math.max(0, last.stars - first.stars)
      : 0;

  const starsPerDay = starDelta / windowDays;
  const forksPerDay = forkDelta / windowDays;

  const starComponent = Math.min(40, Math.round(Math.log1p(starsPerDay) * 14 * 100) / 100);
  const forkComponent = Math.min(30, Math.round(Math.log1p(forksPerDay * 3) * 15 * 100) / 100);
  const activityComponent = (recentPush ? 15 : 0) + Math.min(15, releaseDelta * 5);

  const score = Math.min(100, Math.max(0, Math.round((starComponent + forkComponent + activityComponent) * 100) / 100));

  return {
    momentum_score: score,
    momentum_window_days: windowDays,
    reason: `documented_${windowDays}d_window`
  };
}

export interface RankResourceInput {
  rubric: RubricBreakdown;
  verificationLevel: VerificationLevel;
  accessClass: AccessClass;
  upstreamUpdatedAt: string | null;
  momentum: MomentumResult;
  now?: Date | string;
}

const VERIFICATION_BONUS: Record<VerificationLevel, number> = {
  hands_on_tested: 12,
  editorially_curated: 10,
  source_verified: 6,
  discovered: 2
};

export function rankResource(input: RankResourceInput): ResourceRank {
  const nowMs =
    input.now === undefined
      ? Date.now()
      : typeof input.now === 'string'
        ? Date.parse(input.now)
        : input.now.getTime();

  const rubricTotal = Number.isFinite(input.rubric.total)
    ? Math.min(100, Math.max(0, input.rubric.total))
    : 0;
  const reasons: string[] = [];
  let score = rubricTotal * 0.7;
  reasons.push(`Quality rubric ${rubricTotal}/100`);

  const verBonus = VERIFICATION_BONUS[input.verificationLevel] ?? 2;
  score += verBonus;
  reasons.push(`Verification level: ${input.verificationLevel}`);

  if (input.upstreamUpdatedAt) {
    const updMs = Date.parse(input.upstreamUpdatedAt);
    if (Number.isFinite(updMs) && Number.isFinite(nowMs)) {
      const ageDays = Math.max(0, (nowMs - updMs) / 86_400_000);
      if (ageDays <= 30) {
        score += 10;
        reasons.push('Updated within 30 days');
      } else if (ageDays <= 90) {
        score += 6;
        reasons.push('Updated within 90 days');
      } else if (ageDays <= 180) {
        score += 3;
        reasons.push('Updated within 180 days');
      }
    }
  }

  if (input.accessClass === 'osi_open_source' || input.accessClass === 'free_hosted_no_expiry') {
    score += 6;
    reasons.push(`Permanent/open access (${input.accessClass})`);
  } else if (input.accessClass === 'free_trial') {
    score -= 10;
    reasons.push('Free trial opt-in modifier applied');
  }

  if (
    typeof input.momentum.momentum_score === 'number' &&
    Number.isFinite(input.momentum.momentum_score) &&
    input.momentum.momentum_window_days !== null
  ) {
    const safeMomentum = Math.min(100, Math.max(0, input.momentum.momentum_score));
    const momentumBonus = Math.min(8, Math.round((safeMomentum / 100) * 8 * 100) / 100);
    score += momentumBonus;
    reasons.push(
      `Documented ${input.momentum.momentum_window_days}d momentum (${safeMomentum}/100)`
    );
  }

  const clamped = Math.min(100, Math.max(0, Math.round(score * 100) / 100));
  return {
    score: clamped,
    reasons
  };
}
