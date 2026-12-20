import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { reviewDueAt, isReviewOverdue, REVIEW_TTL_DAYS } = require('../shared/eligibility.cjs') as {
  reviewDueAt: (resource: unknown) => string | null;
  isReviewOverdue: (resource: unknown, now?: Date | string) => boolean;
  REVIEW_TTL_DAYS: Record<string, number>;
};

const DAY_MS = 86_400_000;

export type QueueStatus =
  | 'pending_review'
  | 'in_review'
  | 'approved'
  | 'rejected'
  | 'held'
  | 'deferred_upstream_error';

export interface ReviewPacket {
  packet_id: string;
  stable_id: string;
  slug: string;
  title: string;
  source_id: string;
  access_class: string;
  reason_codes: string[];
  consequence_score: number;
  formal_review_due_at: string | null;
  planned_review_day: string;
  overdue: boolean;
  days_until_due: number | null;
  status: QueueStatus;
  revision: number;
  evidence_fingerprint: string;
  evidence_refs: string[];
  before_claims: Record<string, unknown> | null;
  proposed_claims: Record<string, unknown> | null;
  decision_ids: string[];
  created_at: string;
  updated_at: string;
  disposition_note: string | null;
}

export interface ReviewQueueDocument {
  schema_version: '1.0.0';
  generated_at: string;
  clock_iso: string;
  horizon_days: number;
  daily_capacity_required: number;
  cohorts: {
    overdue: number;
    due_7d: number;
    due_14d: number;
    due_30d: number;
    due_90d: number;
    total_active: number;
  };
  schedule_by_day: Record<string, string[]>;
  packets: ReviewPacket[];
}

export interface ResourceLike {
  stable_id: string;
  slug: string;
  title: string;
  source_id: string;
  canonical_url: string;
  access: {
    class: string;
    limits: string | null;
    region: string | null;
    evidence_url: string;
  };
  license: {
    commercial_use: string;
    evidence_url: string;
  };
  event?: { starts_at?: string | null; ends_at?: string | null } | null;
  verification: {
    level: string;
    last_verified_at: string;
    evidence_urls: string[];
  };
  related?: { kits?: string[]; tracks?: string[]; lab?: string[] };
  rank?: { score?: number };
  resource_type?: string;
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function addUtcDays(iso: string, days: number): string {
  const ms = Date.parse(iso);
  return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}

export function computeEvidenceFingerprint(resource: ResourceLike): string {
  const canonical = JSON.stringify({
    stable_id: resource.stable_id,
    access: resource.access,
    license: resource.license,
    event: resource.event ?? null,
    last_verified_at: resource.verification?.last_verified_at ?? null,
    level: resource.verification?.level ?? null
  });
  return sha256(canonical).slice(0, 16);
}

/**
 * Builds a consequence-sorted, staggered review queue across all active records.
 * Never alters formal reviewDueAt timestamps; splits synchronized cohorts across
 * usable days ahead of their deadline via ceil(remaining / usableDays).
 */
export function buildReviewQueue(
  resources: readonly ResourceLike[],
  options: {
    now: Date | string;
    usableDaysBeforeWave?: number;
    minDailyQuota?: number;
    prominentIds?: ReadonlySet<string>;
    userReportedIds?: ReadonlySet<string>;
    existingPackets?: readonly ReviewPacket[];
  }
): ReviewQueueDocument {
  const nowIso = options.now instanceof Date ? options.now.toISOString() : new Date(options.now).toISOString();
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(nowMs)) throw new Error('Invalid clock timestamp for review queue');

  const existingByStableId = new Map<string, ReviewPacket>();
  for (const pkt of options.existingPackets ?? []) {
    existingByStableId.set(pkt.stable_id, pkt);
  }

  let overdueCount = 0;
  let due7Count = 0;
  let due14Count = 0;
  let due30Count = 0;
  let due90Count = 0;

  const rawItems: Array<{
    resource: ResourceLike;
    dueAt: string | null;
    overdue: boolean;
    daysUntilDue: number | null;
    consequenceScore: number;
    reasons: string[];
  }> = [];

  for (const r of resources) {
    const dueAt = reviewDueAt(r);
    const overdue = isReviewOverdue(r, nowIso);
    const daysUntilDue = dueAt ? Math.floor((Date.parse(dueAt) - nowMs) / DAY_MS) : null;
    const ttl = REVIEW_TTL_DAYS[r.access?.class] ?? 90;

    if (overdue) overdueCount += 1;
    else if (daysUntilDue !== null) {
      if (daysUntilDue <= 7) due7Count += 1;
      if (daysUntilDue <= 14) due14Count += 1;
      if (daysUntilDue <= 30) due30Count += 1;
      if (daysUntilDue <= 90) due90Count += 1;
    }

    const reasons: string[] = [];
    let score = 0;

    if (overdue) {
      score += 100;
      reasons.push('review_overdue');
    } else if (daysUntilDue !== null && daysUntilDue <= 7) {
      score += 75;
      reasons.push('due_within_7d');
    } else if (daysUntilDue !== null && daysUntilDue <= 14) {
      score += 55;
      reasons.push('due_within_14d');
    } else if (daysUntilDue !== null && daysUntilDue <= 30) {
      score += 35;
      reasons.push('due_within_30d');
    } else {
      score += 10;
      reasons.push('cohort_90d_scheduled');
    }

    if (options.userReportedIds?.has(r.stable_id)) {
      score += 60;
      reasons.push('user_report_pending');
    }
    if (r.event?.ends_at) {
      const endsDays = Math.floor((Date.parse(r.event.ends_at) - nowMs) / DAY_MS);
      if (endsDays <= 7) {
        score += 50;
        reasons.push('offer_expiring_soon');
      }
    }
    if ((r.related?.kits?.length ?? 0) > 0 || (r.related?.tracks?.length ?? 0) > 0 || options.prominentIds?.has(r.stable_id)) {
      score += 25;
      reasons.push('prominent_or_kit_dependency');
    }
    if (ttl === 30) {
      score += 20;
      reasons.push('volatile_30d_access_class');
    }
    if (!['allowed', 'restricted', 'noncommercial_only'].includes(r.license?.commercial_use)) {
      score += 12;
      reasons.push('unknown_commercial_use');
    }
    if (r.access?.region == null) {
      score += 5;
      reasons.push('unknown_region');
    }
    if (r.resource_type === 'workflow' || r.resource_type === 'template') {
      score += 8;
      reasons.push('underrepresented_task_type');
    }

    rawItems.push({ resource: r, dueAt, overdue, daysUntilDue, consequenceScore: score, reasons });
  }

  rawItems.sort((a, b) => {
    if (b.consequenceScore !== a.consequenceScore) return b.consequenceScore - a.consequenceScore;
    const ad = a.dueAt ?? '9999-12-31T00:00:00.000Z';
    const bd = b.dueAt ?? '9999-12-31T00:00:00.000Z';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return a.resource.stable_id < b.resource.stable_id ? -1 : a.resource.stable_id > b.resource.stable_id ? 1 : 0;
  });

  // Compute daily staggered quota for urgent items (overdue + due within 14 days).
  const urgentCount = rawItems.filter((x) => x.overdue || (x.daysUntilDue !== null && x.daysUntilDue <= 14)).length;
  const usableDays = Math.max(1, options.usableDaysBeforeWave ?? 7);
  const dailyCapacityRequired = Math.max(
    options.minDailyQuota ?? 7,
    urgentCount > 0 ? Math.ceil(urgentCount / usableDays) : 0
  );

  const scheduleByDay: Record<string, string[]> = {};
  const packets: ReviewPacket[] = [];

  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const item = rawItems[idx];
    const r = item.resource;
    const isUrgent = item.overdue || (item.daysUntilDue !== null && item.daysUntilDue <= 14);
    let dayOffset: number;
    if (isUrgent) {
      dayOffset = Math.min(usableDays - 1, Math.floor(idx / Math.max(1, dailyCapacityRequired)));
    } else if (item.daysUntilDue !== null && item.daysUntilDue <= 30) {
      dayOffset = usableDays + Math.floor((idx % 14) / 2);
    } else {
      // Spread 90-day cohort evenly across days 15..55 well ahead of the ~68-day wave.
      dayOffset = 15 + (idx % 40);
    }

    const plannedDay = addUtcDays(nowIso, dayOffset);
    if (!scheduleByDay[plannedDay]) scheduleByDay[plannedDay] = [];
    scheduleByDay[plannedDay].push(r.stable_id);

    const prev = existingByStableId.get(r.stable_id);
    const fingerprint = computeEvidenceFingerprint(r);
    const evidenceChanged = prev ? prev.evidence_fingerprint !== fingerprint : false;

    const packet: ReviewPacket = {
      packet_id: prev && !evidenceChanged ? prev.packet_id : `rev:${r.stable_id}:${fingerprint}`,
      stable_id: r.stable_id,
      slug: r.slug,
      title: r.title,
      source_id: r.source_id,
      access_class: r.access.class,
      reason_codes: item.reasons,
      consequence_score: item.consequenceScore,
      formal_review_due_at: item.dueAt,
      planned_review_day: plannedDay,
      overdue: item.overdue,
      days_until_due: item.daysUntilDue,
      status: prev && !evidenceChanged ? prev.status : 'pending_review',
      revision: prev ? (evidenceChanged ? prev.revision + 1 : prev.revision) : 1,
      evidence_fingerprint: fingerprint,
      evidence_refs: r.verification.evidence_urls,
      before_claims: prev?.before_claims ?? {
        access_class: r.access.class,
        limits: r.access.limits,
        commercial_use: r.license.commercial_use,
        region: r.access.region,
        last_verified_at: r.verification.last_verified_at
      },
      proposed_claims: prev && !evidenceChanged ? prev.proposed_claims : null,
      decision_ids: prev && !evidenceChanged ? [...prev.decision_ids] : [],
      created_at: prev ? prev.created_at : nowIso,
      updated_at: nowIso,
      disposition_note: prev && !evidenceChanged ? prev.disposition_note : null
    };
    packets.push(packet);
  }

  return {
    schema_version: '1.0.0',
    generated_at: nowIso,
    clock_iso: nowIso,
    horizon_days: 90,
    daily_capacity_required: dailyCapacityRequired,
    cohorts: {
      overdue: overdueCount,
      due_7d: due7Count,
      due_14d: due14Count,
      due_30d: due30Count,
      due_90d: due90Count,
      total_active: resources.length
    },
    schedule_by_day: Object.fromEntries(Object.entries(scheduleByDay).sort((a, b) => a[0].localeCompare(b[0]))),
    packets
  };
}

export interface DecisionApplicationResult {
  applied: boolean;
  reason: 'applied' | 'duplicate_decision_idempotent' | 'stale_revision_rejected' | 'stale_evidence_rejected' | 'packet_not_found';
  packet: ReviewPacket | null;
}

/**
 * Durable optimistic-concurrency decision handler.
 * Prevents stale writers, duplicate approvals, and stale decisions overwriting newer evidence.
 */
export function applyReviewDecision(
  queue: ReviewQueueDocument,
  input: {
    stable_id: string;
    decision_id: string;
    expected_revision: number;
    expected_evidence_fingerprint: string;
    new_status: QueueStatus;
    disposition_note?: string;
    proposed_claims?: Record<string, unknown> | null;
    decided_at: string;
  }
): DecisionApplicationResult {
  const pkt = queue.packets.find((p) => p.stable_id === input.stable_id) ?? null;
  if (!pkt) return { applied: false, reason: 'packet_not_found', packet: null };

  // Idempotent duplicate approval check
  if (pkt.decision_ids.includes(input.decision_id)) {
    return { applied: false, reason: 'duplicate_decision_idempotent', packet: pkt };
  }
  // Reject stale decision targeting older evidence
  if (pkt.evidence_fingerprint !== input.expected_evidence_fingerprint) {
    return { applied: false, reason: 'stale_evidence_rejected', packet: pkt };
  }
  // Reject competing writer with outdated revision
  if (pkt.revision !== input.expected_revision) {
    return { applied: false, reason: 'stale_revision_rejected', packet: pkt };
  }

  pkt.status = input.new_status;
  pkt.revision += 1;
  pkt.decision_ids.push(input.decision_id);
  pkt.updated_at = input.decided_at;
  if (input.disposition_note !== undefined) pkt.disposition_note = input.disposition_note;
  if (input.proposed_claims !== undefined) pkt.proposed_claims = input.proposed_claims;
  return { applied: true, reason: 'applied', packet: pkt };
}

export function saveReviewQueueAtomic(filePath: string, queue: ReviewQueueDocument): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(queue, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, filePath);
}

export function loadReviewQueue(filePath: string): ReviewQueueDocument | null {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as ReviewQueueDocument;
}

export function renderHumanReviewQueueMarkdown(queue: ReviewQueueDocument, limit = 50): string {
  const lines: string[] = [];
  lines.push('# AI Freebies River — Prioritized Review Queue');
  lines.push('');
  lines.push(`- **Clock (UTC):** ${queue.clock_iso}`);
  lines.push(`- **Active entries tracked:** ${queue.cohorts.total_active}`);
  lines.push(`- **Cohorts:** overdue=${queue.cohorts.overdue}, due ≤7d=${queue.cohorts.due_7d}, due ≤14d=${queue.cohorts.due_14d}, due ≤30d=${queue.cohorts.due_30d}, due ≤90d=${queue.cohorts.due_90d}`);
  lines.push(`- **Daily review pace required ahead of wave:** ≥${queue.daily_capacity_required}/day`);
  lines.push('');
  lines.push('## Top Consequence-Sorted Review Items');
  lines.push('');
  lines.push('| # | Planned Day | Formal Due | Score | Status | Stable ID | Access | Reasons |');
  lines.push('| ---: | --- | --- | ---: | --- | --- | --- | --- |');
  queue.packets.slice(0, limit).forEach((p, idx) => {
    lines.push(
      `| ${idx + 1} | ${p.planned_review_day} | ${p.formal_review_due_at ? p.formal_review_due_at.slice(0, 10) : 'Unknown'} | ${p.consequence_score} | \`${p.status}\` | \`${p.stable_id}\` | ${p.access_class} | ${p.reason_codes.join(', ')} |`
    );
  });
  lines.push('');
  return `${lines.join('\n')}\n`;
}
