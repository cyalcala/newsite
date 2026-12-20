import { createHash } from 'node:crypto';

export type PublicEventType =
  | 'new_to_river'
  | 'upstream_release'
  | 'allowance_improved'
  | 'limit_reduced'
  | 'new_restriction'
  | 'newly_tested'
  | 'region_added'
  | 'fixed'
  | 'restored'
  | 'expiring'
  | 'retired';

export type ChannelType = 'public_change' | 'routine_recheck';

export interface ChangeEventRecord {
  event_id: string;
  stable_id: string;
  slug: string;
  title: string;
  channel: ChannelType;
  event_type: PublicEventType | 'routine_recheck';
  transition_seq: number;
  catalog_version: number;
  changed_at: string;
  published_on_river_at: string;
  last_checked_at: string;
  manila_day: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  task_impact: string;
  source_url: string;
  verification_method: 'http_get' | 'pricing_page_read' | 'license_file_read' | 'github_api' | 'hands_on_test' | 'editorial_review';
  next_action: string;
  consequence_severity: 'high' | 'medium' | 'low';
}

const NON_SUBSTANTIVE_FIELDS = new Set([
  'updated_at',
  'rank',
  'metrics',
  'formatting',
  'html_hash_cosmetic',
  'stars',
  'forks',
  'rebuilt_at'
]);

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/**
 * Formats a UTC ISO timestamp into an Asia/Manila editorial day window (YYYY-MM-DD).
 * Asia/Manila is UTC+08:00 with no DST.
 */
export function toManilaEditorialDay(isoTimestamp: string): string {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) throw new Error(`Invalid ISO timestamp: ${isoTimestamp}`);
  const manilaMs = ms + 8 * 3600 * 1000;
  return new Date(manilaMs).toISOString().slice(0, 10);
}

/**
 * Deterministic stable event identity derived from resource, event type,
 * actual before/after transition, and transition sequence/revision.
 *
 * - Identical retries with the same transition_seq produce the exact same event_id (idempotent).
 * - A real A -> B -> A -> B transition sequence increments transition_seq (1, 2, 3)
 *   so all three distinct transitions are retained without colliding!
 */
export function computeStableEventId(params: {
  stable_id: string;
  event_type: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  transition_seq: number;
  revision: number | string;
}): string {
  const payload = canonicalJson({
    stable_id: params.stable_id,
    event_type: params.event_type,
    before: params.before,
    after: params.after,
    transition_seq: params.transition_seq,
    revision: String(params.revision)
  });
  return `evt_${createHash('sha256').update(payload).digest('hex').slice(0, 20)}`;
}

export function isSubstantiveDiff(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
): boolean {
  if (!before && !after) return false;
  if (!before || !after) return true;
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (NON_SUBSTANTIVE_FIELDS.has(key)) continue;
    if (canonicalJson(before[key] ?? null) !== canonicalJson(after[key] ?? null)) {
      return true;
    }
  }
  return false;
}

export class EventHistoryLedger {
  private readonly events: ChangeEventRecord[] = [];
  private readonly seenIds = new Set<string>();
  private readonly transitionCounts = new Map<string, number>();

  constructor(initialEvents: readonly ChangeEventRecord[] = []) {
    for (const ev of initialEvents) {
      if (!this.seenIds.has(ev.event_id)) {
        this.seenIds.add(ev.event_id);
        this.events.push(ev);
        const key = `${ev.stable_id}::${ev.channel}`;
        const prevSeq = this.transitionCounts.get(key) ?? 0;
        if (ev.transition_seq > prevSeq) this.transitionCounts.set(key, ev.transition_seq);
      }
    }
  }

  /**
   * Appends a transition event idempotently.
   * Rejects cosmetic-only diffs from the public_change channel.
   * Retains all transitions of a genuine A -> B -> A -> B oscillation.
   */
  recordTransition(input: {
    stable_id: string;
    slug: string;
    title: string;
    channel: ChannelType;
    event_type: PublicEventType | 'routine_recheck';
    catalog_version: number;
    revision: number | string;
    changed_at: string;
    published_on_river_at: string;
    last_checked_at: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
    task_impact: string;
    source_url: string;
    verification_method: ChangeEventRecord['verification_method'];
    next_action: string;
    consequence_severity?: 'high' | 'medium' | 'low';
  }): { recorded: boolean; reason: string; event: ChangeEventRecord | null } {
    if (
      input.channel === 'public_change' &&
      input.event_type !== 'new_to_river' &&
      input.event_type !== 'retired' &&
      input.event_type !== 'newly_tested' &&
      !isSubstantiveDiff(input.before, input.after)
    ) {
      return { recorded: false, reason: 'non_substantive_ignored', event: null };
    }

    const seqKey = `${input.stable_id}::${input.channel}`;
    const lastForResource = [...this.events]
      .reverse()
      .find((e) => e.stable_id === input.stable_id && e.channel === input.channel);

    // Exact retry check: same before, same after, same event_type, same revision -> idempotent no-op
    if (
      lastForResource &&
      lastForResource.event_type === input.event_type &&
      canonicalJson(lastForResource.before) === canonicalJson(input.before) &&
      canonicalJson(lastForResource.after) === canonicalJson(input.after)
    ) {
      return { recorded: false, reason: 'idempotent_retry_duplicate', event: lastForResource };
    }

    const nextSeq = (this.transitionCounts.get(seqKey) ?? 0) + 1;
    const event_id = computeStableEventId({
      stable_id: input.stable_id,
      event_type: input.event_type,
      before: input.before,
      after: input.after,
      transition_seq: nextSeq,
      revision: input.revision
    });

    if (this.seenIds.has(event_id)) {
      return {
        recorded: false,
        reason: 'idempotent_event_id_exists',
        event: this.events.find((e) => e.event_id === event_id) ?? null
      };
    }

    const severity: 'high' | 'medium' | 'low' =
      input.consequence_severity ??
      (['limit_reduced', 'new_restriction', 'retired', 'expiring'].includes(input.event_type)
        ? 'high'
        : ['allowance_improved', 'newly_tested', 'region_added', 'fixed', 'restored'].includes(input.event_type)
          ? 'medium'
          : 'low');

    const record: ChangeEventRecord = {
      event_id,
      stable_id: input.stable_id,
      slug: input.slug,
      title: input.title,
      channel: input.channel,
      event_type: input.event_type,
      transition_seq: nextSeq,
      catalog_version: input.catalog_version,
      changed_at: input.changed_at,
      published_on_river_at: input.published_on_river_at,
      last_checked_at: input.last_checked_at,
      manila_day: toManilaEditorialDay(input.changed_at),
      before: input.before,
      after: input.after,
      task_impact: input.task_impact,
      source_url: input.source_url,
      verification_method: input.verification_method,
      next_action: input.next_action,
      consequence_severity: severity
    };

    this.seenIds.add(event_id);
    this.transitionCounts.set(seqKey, nextSeq);
    this.events.push(record);
    return { recorded: true, reason: 'recorded', event: record };
  }

  getPublicChanges(): ChangeEventRecord[] {
    return this.events.filter((e) => e.channel === 'public_change');
  }

  getRoutineRechecks(): ChangeEventRecord[] {
    return this.events.filter((e) => e.channel === 'routine_recheck');
  }

  getAll(): ChangeEventRecord[] {
    return [...this.events];
  }
}

/**
 * Groups multiple public events for the same resource within the same catalog_version
 * into one coherent visitor story while keeping every underlying event intact.
 */
export function groupCoherentStories(events: readonly ChangeEventRecord[]): Array<{
  story_id: string;
  stable_id: string;
  slug: string;
  title: string;
  catalog_version: number;
  changed_at: string;
  manila_day: string;
  primary_event_type: string;
  consequence_severity: 'high' | 'medium' | 'low';
  events: ChangeEventRecord[];
}> {
  const byKey = new Map<string, ChangeEventRecord[]>();
  for (const ev of events) {
    if (ev.channel !== 'public_change') continue;
    const key = `${ev.stable_id}::v${ev.catalog_version}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(ev);
  }
  const sevRank = { high: 3, medium: 2, low: 1 };
  const stories = [];
  for (const [key, list] of byKey) {
    list.sort((a, b) => sevRank[b.consequence_severity] - sevRank[a.consequence_severity] || b.changed_at.localeCompare(a.changed_at));
    const head = list[0];
    stories.push({
      story_id: `story_${createHash('sha256').update(key).digest('hex').slice(0, 12)}`,
      stable_id: head.stable_id,
      slug: head.slug,
      title: head.title,
      catalog_version: head.catalog_version,
      changed_at: head.changed_at,
      manila_day: head.manila_day,
      primary_event_type: head.event_type,
      consequence_severity: head.consequence_severity,
      events: list
    });
  }
  stories.sort((a, b) => b.changed_at.localeCompare(a.changed_at) || sevRank[b.consequence_severity] - sevRank[a.consequence_severity] || a.stable_id.localeCompare(b.stable_id));
  return stories;
}
