import { createRequire } from 'node:module';
import type {
  AccessClass,
  ResourceMetrics,
  ResourceRank,
  VerificationLevel
} from '../shared/types.ts';
import rankingConfigJson from '../../content/freebies/ranking.config.json' with { type: 'json' };

const require = createRequire(import.meta.url);
const { VALID_ACCESS_CLASSES } = require('../shared/eligibility.cjs') as {
  VALID_ACCESS_CLASSES: readonly string[];
};
const VALID_ACCESS_CLASS_SET = new Set(VALID_ACCESS_CLASSES);
const VERIFICATION_LEVEL_ORDER = [
  'discovered',
  'source_verified',
  'editorially_curated',
  'hands_on_tested'
] as const;

export interface RecencyBand { max_age_days: number; points: number; label: string }
export interface RankingConfig {
  version: string;
  rubric_weight: number;
  verification_bonus: Record<string, number>;
  recency_bonus: RecencyBand[];
  permanent_access: { classes: string[]; points: number };
  trial_penalty: { classes: string[]; points: number };
  momentum: { max_points: number };
}

function isFiniteInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

export function validateRankingConfig(raw: unknown): RankingConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid ranking config: expected object');
  }
  const c = raw as Record<string, unknown>;
  if (!isFiniteInRange(c.rubric_weight, 0, 1)) {
    throw new Error('Invalid ranking config: rubric_weight must be a finite number in 0..1');
  }
  const vb = c.verification_bonus as Record<string, unknown> | undefined;
  if (!vb || typeof vb !== 'object' || Array.isArray(vb)) {
    throw new Error('Invalid ranking config: verification_bonus must be an object');
  }
  for (const req of VERIFICATION_LEVEL_ORDER) {
    if (!Object.hasOwn(vb, req)) throw new Error(`Invalid ranking config: verification_bonus.${req} is required`);
  }
  for (const [k, v] of Object.entries(vb)) {
    if (!(VERIFICATION_LEVEL_ORDER as readonly string[]).includes(k)) {
      throw new Error(`Invalid ranking config: verification_bonus.${k} is not a recognized verification level`);
    }
    if (!isFiniteInRange(v, 0, 30)) throw new Error(`Invalid ranking config: verification_bonus.${k} must be 0..30`);
  }
  {
    for (let i = 1; i < VERIFICATION_LEVEL_ORDER.length; i++) {
      const prev = vb[VERIFICATION_LEVEL_ORDER[i - 1]] as number;
      const cur = vb[VERIFICATION_LEVEL_ORDER[i]] as number;
      if (!(prev <= cur)) {
        throw new Error(
          `Invalid ranking config: verification_bonus must be monotone (${VERIFICATION_LEVEL_ORDER[i - 1]} <= ${VERIFICATION_LEVEL_ORDER[i]})`
        );
      }
    }
  }
  if (!Array.isArray(c.recency_bonus)) {
    throw new Error('Invalid ranking config: recency_bonus must be an array');
  }
  if (c.recency_bonus.length > 10) {
    throw new Error('Invalid ranking config: recency_bonus must have at most 10 bands');
  }
  let prevMaxAge = -Infinity;
  let prevPoints = Infinity;
  for (const band of c.recency_bonus) {
    if (!band || typeof band !== 'object') throw new Error('Invalid ranking config: recency_bonus band must be object');
    const b = band as Record<string, unknown>;
    if (!Number.isInteger(b.max_age_days) || (b.max_age_days as number) < 1) {
      throw new Error('Invalid ranking config: recency_bonus.max_age_days must be >= 1');
    }
    if (!isFiniteInRange(b.points, 0, 30)) {
      throw new Error('Invalid ranking config: recency_bonus.points must be 0..30');
    }
    if (typeof b.label !== 'string' || !b.label.trim()) {
      throw new Error('Invalid ranking config: recency_bonus.label must be non-empty');
    }
    const maxAge = b.max_age_days as number;
    const points = b.points as number;
    if (!(maxAge > prevMaxAge)) {
      throw new Error('Invalid ranking config: recency_bonus.max_age_days must be strictly increasing in array order');
    }
    if (!(points <= prevPoints)) {
      throw new Error('Invalid ranking config: recency_bonus.points must be non-increasing in array order');
    }
    prevMaxAge = maxAge;
    prevPoints = points;
  }
  const checkMod = (name: 'permanent_access' | 'trial_penalty', min: number, max: number) => {
    const m = c[name] as Record<string, unknown> | undefined;
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error(`Invalid ranking config: ${name} required`);
    if (!Array.isArray(m.classes) || m.classes.some((x) => typeof x !== 'string' || !x.trim())) {
      throw new Error(`Invalid ranking config: ${name}.classes must be string array`);
    }
    if (!isFiniteInRange(m.points, min, max)) {
      throw new Error(`Invalid ranking config: ${name}.points must be ${min}..${max}`);
    }
  };
  checkMod('permanent_access', 0, 30);
  checkMod('trial_penalty', -50, 0);
  const permanentClasses = (c.permanent_access as { classes: string[] }).classes;
  const trialClasses = (c.trial_penalty as { classes: string[] }).classes;
  const checkUniqueKnownClasses = (name: string, classes: string[]) => {
    const seen = new Set<string>();
    for (const cls of classes) {
      if (!VALID_ACCESS_CLASS_SET.has(cls)) {
        throw new Error(`Invalid ranking config: ${name}.classes contains unknown access class '${cls}'`);
      }
      if (seen.has(cls)) {
        throw new Error(`Invalid ranking config: ${name}.classes contains duplicate access class '${cls}'`);
      }
      seen.add(cls);
    }
  };
  checkUniqueKnownClasses('permanent_access', permanentClasses);
  checkUniqueKnownClasses('trial_penalty', trialClasses);
  const trialSet = new Set(trialClasses);
  for (const cls of permanentClasses) {
    if (trialSet.has(cls)) {
      throw new Error(`Invalid ranking config: permanent_access and trial_penalty classes must be disjoint ('${cls}')`);
    }
  }
  const mom = c.momentum as Record<string, unknown> | undefined;
  if (!mom || typeof mom !== 'object' || Array.isArray(mom) || !isFiniteInRange(mom.max_points, 0, 30)) {
    throw new Error('Invalid ranking config: momentum.max_points must be 0..30');
  }
  return raw as RankingConfig;
}

/** Single source of truth for ranking weights: content/freebies/ranking.config.json. */
export const RANKING_CONFIG: RankingConfig = validateRankingConfig(rankingConfigJson);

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

export interface RankComponent { key: string; label: string; points: number }

export interface RankBreakdown {
  score: number;
  reasons: string[];
  components: RankComponent[];
}

/** Itemised, human-readable explanation. rankResource() is a thin wrapper over this. */
export function explainRank(input: RankResourceInput, config: RankingConfig = RANKING_CONFIG): RankBreakdown {
  const safeConfig = config === RANKING_CONFIG ? config : validateRankingConfig(config);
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
  const components: RankComponent[] = [];
  const rubricPoints = rubricTotal * safeConfig.rubric_weight;
  let score = rubricPoints;
  reasons.push(`Quality rubric ${rubricTotal}/100`);
  components.push({ key: 'rubric', label: `Quality rubric ${rubricTotal}/100 x ${safeConfig.rubric_weight}`, points: rubricPoints });

  const verBonus = safeConfig.verification_bonus[input.verificationLevel] ?? safeConfig.verification_bonus.discovered ?? 2;
  score += verBonus;
  reasons.push(`Verification level: ${input.verificationLevel}`);
  components.push({ key: 'verification', label: `Verification level: ${input.verificationLevel}`, points: verBonus });

  if (input.upstreamUpdatedAt) {
    const updMs = Date.parse(input.upstreamUpdatedAt);
    if (Number.isFinite(updMs) && Number.isFinite(nowMs) && updMs <= nowMs + 86_400_000) {
      const ageDays = Math.max(0, (nowMs - updMs) / 86_400_000);
      const band = [...safeConfig.recency_bonus]
        .sort((a, b) => a.max_age_days - b.max_age_days)
        .find((b) => ageDays <= b.max_age_days);
      if (band) {
        score += band.points;
        reasons.push(band.label);
        components.push({ key: 'recency', label: band.label, points: band.points });
      }
    }
  }

  if (safeConfig.permanent_access.classes.includes(input.accessClass)) {
    score += safeConfig.permanent_access.points;
    reasons.push(`Permanent/open access (${input.accessClass})`);
    components.push({ key: 'access', label: `Permanent/open access (${input.accessClass})`, points: safeConfig.permanent_access.points });
  } else if (safeConfig.trial_penalty.classes.includes(input.accessClass)) {
    score += safeConfig.trial_penalty.points;
    reasons.push('Free trial opt-in modifier applied');
    components.push({ key: 'access', label: 'Free trial opt-in modifier applied', points: safeConfig.trial_penalty.points });
  }

  if (
    typeof input.momentum.momentum_score === 'number' &&
    Number.isFinite(input.momentum.momentum_score) &&
    input.momentum.momentum_window_days !== null
  ) {
    const safeMomentum = Math.min(100, Math.max(0, input.momentum.momentum_score));
    const momentumBonus = Math.min(
      safeConfig.momentum.max_points,
      Math.round((safeMomentum / 100) * safeConfig.momentum.max_points * 100) / 100
    );
    score += momentumBonus;
    reasons.push(`Documented ${input.momentum.momentum_window_days}d momentum (${safeMomentum}/100)`);
    components.push({
      key: 'momentum',
      label: `Documented ${input.momentum.momentum_window_days}d momentum (${safeMomentum}/100)`,
      points: momentumBonus
    });
  }

  const safeScore = Number.isFinite(score) ? score : 0;
  const clamped = Math.min(100, Math.max(0, Math.round(safeScore * 100) / 100));
  return { score: clamped, reasons, components };
}

export function rankResource(input: RankResourceInput): ResourceRank {
  const { score, reasons } = explainRank(input);
  return { score, reasons };
}
