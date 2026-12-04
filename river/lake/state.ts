import { redactToString } from '../shared/redact.ts';
import type { LakeDb } from './db.ts';

export interface LakeStateCounters {
  fetched: number | null;
  observed: number | null;
  observedTotal: number | null;
  candidate: number | null;
  qualified: number | null;
  qualifiedTotal: number | null;
  quarantined: number | null;
  held: number | null;
  rejected: number | null;
  published: number | null;
  updated: number | null;
  withdrawn: number | null;
  expired: number | null;
  replayed: number | null;
}

export interface CursorStatus {
  cursorKey: string;
  cursorValue: string;
  updatedAt: string;
  ageSeconds: number | null;
}

export interface SourceHealthStatus {
  sourceId: string;
  kind: string;
  health: string;
  consecutiveFailures: number;
  paused: boolean;
  etag: string | null;
  cursorUpdatedAt: string | null;
  updatedAt: string;
}

export interface LastRunStatus {
  id: string;
  job: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
}

export interface LakeStateReport {
  ok: boolean;
  checkedAt: string;
  counts: LakeStateCounters | null;
  cursors: CursorStatus[] | null;
  sources: SourceHealthStatus[] | null;
  lastRun: LastRunStatus | null;
  error: string | null;
}

export async function inspectLakeState(
  db: LakeDb | null,
  now: Date | string = new Date()
): Promise<LakeStateReport> {
  const checkedAt = typeof now === 'string' ? now : now.toISOString();
  const nowMs = Date.parse(checkedAt);

  if (!db) {
    return {
      ok: false,
      checkedAt,
      counts: null,
      cursors: null,
      sources: null,
      lastRun: null,
      error: 'Lake database is not configured'
    };
  }

  try {
    const [fetchRes, candidateStateRes, decisionsRes, cursorsRes, sourcesRes, lastRunRes] =
      await Promise.all([
        db.executeRead('SELECT COUNT(*) AS cnt FROM lake_fetches'),
        db.executeRead('SELECT state, COUNT(*) AS cnt FROM lake_candidates GROUP BY state'),
        db.executeRead(`SELECT COUNT(*) AS cnt,
          COUNT(DISTINCT CASE WHEN to_state = 'qualified' THEN candidate_id END) AS qualified,
          (SELECT COUNT(DISTINCT candidate_id) FROM lake_sightings) AS observed FROM lake_decisions`),
        db.executeRead('SELECT cursor_key, cursor_value, updated_at FROM lake_cursors ORDER BY cursor_key ASC'),
        db.executeRead(
          `SELECT source_id, kind, health, consecutive_failures, paused, etag, cursor_updated_at, updated_at
           FROM lake_sources ORDER BY source_id ASC`
        ),
        db.executeRead(
          'SELECT id, job, started_at, finished_at, status FROM lake_runs ORDER BY started_at DESC LIMIT 1'
        )
      ]);

    const stateCounts = new Map<string, number>();
    for (const row of candidateStateRes.rows) {
      stateCounts.set(String(row.state), Number(row.cnt));
    }

    const counts: LakeStateCounters = {
      fetched: Number(fetchRes.rows[0]?.cnt ?? 0),
      observed: stateCounts.get('observed') ?? 0,
      observedTotal: Number(decisionsRes.rows[0]?.observed ?? 0),
      candidate: stateCounts.get('candidate') ?? 0,
      qualified: stateCounts.get('qualified') ?? 0,
      qualifiedTotal: Number(decisionsRes.rows[0]?.qualified ?? 0),
      quarantined: stateCounts.get('quarantined') ?? 0,
      held: stateCounts.get('held') ?? 0,
      rejected: stateCounts.get('rejected') ?? 0,
      published: stateCounts.get('published') ?? 0,
      updated: stateCounts.get('updated') ?? 0,
      withdrawn: stateCounts.get('withdrawn') ?? 0,
      expired: stateCounts.get('expired') ?? 0,
      replayed: Number(decisionsRes.rows[0]?.cnt ?? 0)
    };

    const cursors: CursorStatus[] = cursorsRes.rows.map((r) => {
      const updatedAt = String(r.updated_at);
      const updatedMs = Date.parse(updatedAt);
      const ageSeconds =
        Number.isFinite(nowMs) && Number.isFinite(updatedMs)
          ? Math.max(0, Math.floor((nowMs - updatedMs) / 1000))
          : null;
      return {
        cursorKey: String(r.cursor_key),
        cursorValue: String(r.cursor_value),
        updatedAt,
        ageSeconds
      };
    });

    const sources: SourceHealthStatus[] = sourcesRes.rows.map((r) => ({
      sourceId: String(r.source_id),
      kind: String(r.kind),
      health: String(r.health),
      consecutiveFailures: Number(r.consecutive_failures),
      paused: Number(r.paused) === 1,
      etag: r.etag !== null && r.etag !== undefined ? String(r.etag) : null,
      cursorUpdatedAt:
        r.cursor_updated_at !== null && r.cursor_updated_at !== undefined
          ? String(r.cursor_updated_at)
          : null,
      updatedAt: String(r.updated_at)
    }));

    const lastRunRow = lastRunRes.rows[0];
    const lastRun: LastRunStatus | null = lastRunRow
      ? {
          id: String(lastRunRow.id),
          job: String(lastRunRow.job),
          startedAt: String(lastRunRow.started_at),
          finishedAt:
            lastRunRow.finished_at !== null && lastRunRow.finished_at !== undefined
              ? String(lastRunRow.finished_at)
              : null,
          status: String(lastRunRow.status)
        }
      : null;

    return {
      ok: true,
      checkedAt,
      counts,
      cursors,
      sources,
      lastRun,
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      checkedAt,
      counts: null,
      cursors: null,
      sources: null,
      lastRun: null,
      error: redactToString(err)
    };
  }
}
