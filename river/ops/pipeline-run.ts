import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { evaluateSourcePolicy } from '../adapters/types.ts';
import {
  classifyResourceDomain,
  createRequestBudget,
  scheduleFairSourceQueue,
  type SourceYieldMetrics
} from '../adapters/channels.ts';
import {
  buildReviewQueue,
  loadReviewQueue,
  renderHumanReviewQueueMarkdown,
  saveReviewQueueAtomic,
  type ResourceLike
} from './review-queue.ts';
import { EventHistoryLedger, toManilaEditorialDay } from './event-history.ts';
import type { SourceEntry } from '../shared/types.ts';

const require = createRequire(import.meta.url);
const { isPublicEligible, isReviewOverdue } = require('../shared/eligibility.cjs') as {
  isPublicEligible: (resource: unknown, now?: Date | string) => boolean;
  isReviewOverdue: (resource: unknown, now?: Date | string) => boolean;
};

export interface AccountableRunOptions {
  mode: 'dry-run' | 'replay';
  rootDir: string;
  clock: string;
  budget: number;
  sourcesFilter: string[] | null;
  maxItems: number;
  outDir: string;
  resumeToken: string | null;
  queuePath: string;
  commitStaged?: boolean;
}

export interface StageTransitionRecord {
  stage: string;
  input_count: number;
  input_unit: string;
  output_count: number;
  output_unit: string;
  started_at: string;
  finished_at: string;
  reason_codes: string[];
  evidence_refs: string[];
}

export interface AccountableRunSummary {
  schema_version: '1.0.0';
  run_id: string;
  mode: 'dry-run' | 'replay';
  status: 'ok' | 'degraded_zero_yield' | 'failed';
  resume_token: string;
  next_resume_token: string | null;
  timestamps: {
    clock_iso: string;
    manila_editorial_day: string;
    source_checked_at: string | null;
    reviewed_at: string | null;
    built_at: string | null;
    deployed_at: string | null;
    public_observed_at: string | null;
  };
  request_budget: {
    cap: number;
    used: number;
    remaining: number;
    retries: number;
    redirects: number;
    policy_fetches: number;
  };
  unit_reconciliation: {
    registry_sources_total: number;
    sources_considered: number;
    sources_skipped: number;
    editorial_resource_files: number;
    active_eligible_resources: number;
    due_items_queued: number;
    items_processed_in_slice: number;
    items_deferred_by_cap: number;
    review_packets_persisted: number;
    public_events_emitted: number;
    routine_rechecks_emitted: number;
    by_domain_class: Record<string, number>;
  };
  skipped_sources: Array<{
    source_id: string;
    reason: string;
    future_disposition: string;
  }>;
  source_yield: SourceYieldMetrics[];
  transitions: StageTransitionRecord[];
  outputs: {
    summary_json: string;
    review_queue_json: string;
    review_queue_md: string;
    staged_snapshot_dir: string | null;
  };
  warnings: string[];
}

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

function decodeResumeOffset(token: string | null): number {
  if (!token) return 0;
  const m = token.match(/^offset:(\d+)$/);
  return m ? Number(m[1]) : 0;
}

/**
 * Executes a bounded, reproducible, accountable River pipeline run (dry-run or offline replay).
 * Defaults strictly to controlled working files under options.outDir; never touches live
 * data/freebies/ or remote infrastructure.
 */
export function executeAccountableRun(options: AccountableRunOptions): AccountableRunSummary {
  const clockMs = Date.parse(options.clock);
  if (!Number.isFinite(clockMs)) {
    throw new Error(`Invalid --clock timestamp: ${options.clock}`);
  }
  const clockIso = new Date(clockMs).toISOString();
  const manilaDay = toManilaEditorialDay(clockIso);
  const runHash = createHash('sha256')
    .update(`${options.mode}:${clockIso}:${options.budget}:${options.maxItems}:${options.resumeToken ?? 'start'}:${(options.sourcesFilter ?? []).join(',')}`)
    .digest('hex')
    .slice(0, 10);
  const runId = `${options.mode}-${clockIso.slice(0, 10).replace(/-/g, '')}-${runHash}`;
  const budget = createRequestBudget(options.budget);
  const transitions: StageTransitionRecord[] = [];
  const warnings: string[] = [];

  const contentDir = path.join(options.rootDir, 'content', 'freebies');
  const registryPath = path.join(contentDir, 'sources.registry.json');
  const snapshotPath = path.join(options.rootDir, 'data', 'freebies', 'catalog.snapshot.json');
  const resourcesDir = path.join(contentDir, 'resources');

  // Stage 1: Source Registry Evaluation
  const registry = readJson<{ sources: SourceEntry[] }>(registryPath);
  const filterSet = options.sourcesFilter && options.sourcesFilter.length > 0
    ? new Set(options.sourcesFilter)
    : null;

  const permittedSources: SourceEntry[] = [];
  const skippedSources: Array<{ source_id: string; reason: string; future_disposition: string }> = [];

  for (const src of registry.sources) {
    if (filterSet && !filterSet.has(src.source_id)) {
      skippedSources.push({
        source_id: src.source_id,
        reason: 'excluded_by_source_subset_flag',
        future_disposition: 'eligible_on_unfiltered_run'
      });
      continue;
    }
    const policy = evaluateSourcePolicy(src, new Date(clockMs));
    if (!policy.collectionAllowed || !policy.publicationAllowed) {
      skippedSources.push({
        source_id: src.source_id,
        reason: `policy_gated:${policy.reasons.join('|')}`,
        future_disposition: 'hold_until_source_terms_or_lease_renewed'
      });
      continue;
    }
    permittedSources.push(src);
  }

  transitions.push({
    stage: 'source_registry_evaluation',
    input_count: registry.sources.length,
    input_unit: 'registered_sources',
    output_count: permittedSources.length,
    output_unit: 'permitted_sources',
    started_at: clockIso,
    finished_at: clockIso,
    reason_codes: skippedSources.length > 0 ? ['subset_or_policy_filtered'] : ['all_sources_permitted'],
    evidence_refs: ['content/freebies/sources.registry.json']
  });

  // Stage 2: Load Editorial Resources & Snapshot Baseline
  const editorialFiles = fs.readdirSync(resourcesDir).filter((f) => f.endsWith('.json')).sort();
  const editorialResources = editorialFiles.map((f) => readJson<ResourceLike & { status?: string }>(path.join(resourcesDir, f)));
  const permittedSourceIds = new Set(permittedSources.map((s) => s.source_id));
  const scopedResources = editorialResources.filter((r) => !filterSet || permittedSourceIds.has(r.source_id));
  const eligibleResources = scopedResources.filter((r) => isPublicEligible(r, clockIso));

  transitions.push({
    stage: 'editorial_intake_and_eligibility',
    input_count: editorialResources.length,
    input_unit: 'editorial_resource_files',
    output_count: eligibleResources.length,
    output_unit: 'public_eligible_resources',
    started_at: clockIso,
    finished_at: clockIso,
    reason_codes: ['shared_isPublicEligible_applied'],
    evidence_refs: ['content/freebies/resources/*.json', 'river/shared/eligibility.cjs']
  });

  // Stage 3: Due-Work Planner & Durable Review Queue
  const existingQueue = loadReviewQueue(options.queuePath);
  const fullQueue = buildReviewQueue(eligibleResources, {
    now: clockIso,
    existingPackets: existingQueue?.packets ?? []
  });

  const offset = decodeResumeOffset(options.resumeToken);
  const remainingPackets = fullQueue.packets.slice(offset);
  const fairSlice = scheduleFairSourceQueue(
    remainingPackets.map((p) => ({ ...p, priority: p.consequence_score })),
    options.maxItems
  );
  const nextOffset = offset + fairSlice.selected.length;
  const nextResumeToken = nextOffset < fullQueue.packets.length ? `offset:${nextOffset}` : null;

  transitions.push({
    stage: 'due_work_planner',
    input_count: fullQueue.packets.length,
    input_unit: 'active_review_packets',
    output_count: fairSlice.selected.length,
    output_unit: 'scheduled_slice_packets',
    started_at: clockIso,
    finished_at: clockIso,
    reason_codes: [
      `daily_quota_gte_${fullQueue.daily_capacity_required}`,
      `overdue_${fullQueue.cohorts.overdue}`,
      `due_14d_${fullQueue.cohorts.due_14d}`,
      fairSlice.deferred.length > 0 ? 'bounded_by_max_items_resume_preserved' : 'queue_slice_complete'
    ],
    evidence_refs: [options.queuePath]
  });

  // Stage 4: Claim Comparison & Event History (Offline Replay / Dry Run)
  const snapshot = fs.existsSync(snapshotPath)
    ? readJson<{ catalog_version: number; generated_at: string; last_success_at: string | null; resources: ResourceLike[] }>(snapshotPath)
    : null;
  const snapById = new Map<string, ResourceLike>((snapshot?.resources ?? []).map((r) => [r.stable_id, r]));
  const ledger = new EventHistoryLedger();
  const sourceYieldMap = new Map<string, SourceYieldMetrics>();

  for (const src of permittedSources) {
    sourceYieldMap.set(src.source_id, {
      source_id: src.source_id,
      channel: src.kind,
      requests_used: 0,
      newly_eligible: 0,
      useful_corrections: 0,
      duplicates: 0,
      failures: 0,
      unresolved_items: 0,
      last_productive_review_at: null,
      skipped_reason: null,
      future_disposition: null
    });
  }

  const byDomainClass: Record<string, number> = {
    ai_native: 0,
    ai_workflow_companion: 0,
    ordinary_utility: 0,
    learning_material: 0
  };
  for (const r of eligibleResources) {
    const dc = classifyResourceDomain(r);
    byDomainClass[dc] = (byDomainClass[dc] || 0) + 1;
  }

  const eligibleById = new Map(eligibleResources.map((r) => [r.stable_id, r]));
  const nextVersion = (snapshot?.catalog_version ?? 0) + 1;

  for (const pkt of fairSlice.selected) {
    const cur = eligibleById.get(pkt.stable_id);
    if (!cur) continue;
    const prev = snapById.get(pkt.stable_id) ?? null;
    const metrics = sourceYieldMap.get(cur.source_id);

    if (!prev) {
      ledger.recordTransition({
        stable_id: cur.stable_id,
        slug: cur.slug,
        title: cur.title,
        channel: 'public_change',
        event_type: 'new_to_river',
        catalog_version: nextVersion,
        revision: 1,
        changed_at: clockIso,
        published_on_river_at: clockIso,
        last_checked_at: cur.verification.last_verified_at,
        before: null,
        after: { access_class: cur.access.class, limits: cur.access.limits, commercial_use: cur.license.commercial_use },
        task_impact: `New verified ${cur.resource_type ?? 'resource'} added to River.`,
        source_url: cur.access.evidence_url,
        verification_method: 'editorial_review',
        next_action: `Inspect /freebies/r/${cur.slug}/ before adopting.`
      });
      if (metrics) {
        metrics.newly_eligible += 1;
        metrics.last_productive_review_at = clockIso;
      }
    } else {
      const beforeClaims = {
        access_class: prev.access.class,
        limits: prev.access.limits,
        commercial_use: prev.license.commercial_use,
        region: prev.access.region
      };
      const afterClaims = {
        access_class: cur.access.class,
        limits: cur.access.limits,
        commercial_use: cur.license.commercial_use,
        region: cur.access.region
      };
      const diffRecorded = ledger.recordTransition({
        stable_id: cur.stable_id,
        slug: cur.slug,
        title: cur.title,
        channel: 'public_change',
        event_type: 'fixed',
        catalog_version: nextVersion,
        revision: pkt.revision,
        changed_at: clockIso,
        published_on_river_at: clockIso,
        last_checked_at: cur.verification.last_verified_at,
        before: beforeClaims,
        after: afterClaims,
        task_impact: 'Updated verified access, limits, region, or licensing terms.',
        source_url: cur.access.evidence_url,
        verification_method: 'editorial_review',
        next_action: `Review updated terms on /freebies/r/${cur.slug}/.`
      });
      if (diffRecorded.recorded) {
        if (metrics) {
          metrics.useful_corrections += 1;
          metrics.last_productive_review_at = clockIso;
        }
      } else {
        // Routine recheck belongs strictly to the separate routine_recheck channel (never earns a "New" badge!)
        ledger.recordTransition({
          stable_id: cur.stable_id,
          slug: cur.slug,
          title: cur.title,
          channel: 'routine_recheck',
          event_type: 'routine_recheck',
          catalog_version: snapshot?.catalog_version ?? 1,
          revision: pkt.revision,
          changed_at: clockIso,
          published_on_river_at: snapshot?.generated_at ?? clockIso,
          last_checked_at: cur.verification.last_verified_at,
          before: beforeClaims,
          after: afterClaims,
          task_impact: isReviewOverdue(cur, clockIso) ? 'Review overdue — requires fresh verification.' : 'No substantive change observed.',
          source_url: cur.access.evidence_url,
          verification_method: 'editorial_review',
          next_action: isReviewOverdue(cur, clockIso) ? 'Schedule first-party check.' : 'None.'
        });
        if (metrics && pkt.status === 'pending_review') metrics.unresolved_items += 1;
      }
    }
  }

  const publicEvents = ledger.getPublicChanges();
  const routineRechecks = ledger.getRoutineRechecks();

  transitions.push({
    stage: 'claim_comparison_and_events',
    input_count: fairSlice.selected.length,
    input_unit: 'scheduled_slice_packets',
    output_count: publicEvents.length,
    output_unit: 'substantive_public_events',
    started_at: clockIso,
    finished_at: clockIso,
    reason_codes: [
      `routine_rechecks_separated:${routineRechecks.length}`,
      options.mode === 'replay' ? 'offline_deterministic_replay' : 'bounded_dry_run_no_live_writes'
    ],
    evidence_refs: ['data/freebies/catalog.snapshot.json']
  });

  if (fairSlice.selected.length === 0) {
    warnings.push('ZERO_ITEMS_PROCESSED: no eligible packets matched the current filter/resume offset.');
  }

  // Persist durable artifacts under controlled outDir & queuePath
  fs.mkdirSync(options.outDir, { recursive: true });
  const queueOutPath = options.queuePath;
  saveReviewQueueAtomic(queueOutPath, fullQueue);

  const reviewMdPath = path.join(options.outDir, 'review-queue.md');
  fs.writeFileSync(reviewMdPath, renderHumanReviewQueueMarkdown(fullQueue, 60), 'utf8');

  const eventsOutPath = path.join(options.outDir, 'events.json');
  fs.writeFileSync(
    eventsOutPath,
    `${JSON.stringify({ run_id: runId, clock_iso: clockIso, public_changes: publicEvents, routine_rechecks: routineRechecks }, null, 2)}\n`,
    'utf8'
  );

  const summaryPath = path.join(options.outDir, 'run-summary.json');
  const status: AccountableRunSummary['status'] =
    fairSlice.selected.length === 0 ? 'degraded_zero_yield' : 'ok';

  const summary: AccountableRunSummary = {
    schema_version: '1.0.0',
    run_id: runId,
    mode: options.mode,
    status,
    resume_token: options.resumeToken ?? 'offset:0',
    next_resume_token: nextResumeToken,
    timestamps: {
      clock_iso: clockIso,
      manila_editorial_day: manilaDay,
      source_checked_at: options.mode === 'replay' ? null : clockIso,
      reviewed_at: clockIso,
      built_at: null,
      deployed_at: null,
      public_observed_at: null
    },
    request_budget: {
      cap: budget.maxRequests,
      used: budget.used,
      remaining: budget.maxRequests - budget.used,
      retries: budget.retries,
      redirects: budget.redirects,
      policy_fetches: budget.policyFetches
    },
    unit_reconciliation: {
      registry_sources_total: registry.sources.length,
      sources_considered: permittedSources.length,
      sources_skipped: skippedSources.length,
      editorial_resource_files: editorialResources.length,
      active_eligible_resources: eligibleResources.length,
      due_items_queued: fullQueue.packets.length,
      items_processed_in_slice: fairSlice.selected.length,
      items_deferred_by_cap: fairSlice.deferred.length,
      review_packets_persisted: fullQueue.packets.length,
      public_events_emitted: publicEvents.length,
      routine_rechecks_emitted: routineRechecks.length,
      by_domain_class: byDomainClass
    },
    skipped_sources: skippedSources,
    source_yield: [...sourceYieldMap.values()].filter((y) => y.newly_eligible > 0 || y.useful_corrections > 0 || y.unresolved_items > 0 || y.failures > 0),
    transitions,
    outputs: {
      summary_json: summaryPath,
      review_queue_json: queueOutPath,
      review_queue_md: reviewMdPath,
      staged_snapshot_dir: null
    },
    warnings
  };

  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  return summary;
}
