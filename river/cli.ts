import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CuratedAdapter } from './adapters/curated.ts';
import { GitHubAdapter } from './adapters/github.ts';
import { openLakeDb, type LakeDb } from './lake/db.ts';
import { migrateLake } from './lake/migrator.ts';
import { finishRun, startRun } from './lake/repository.ts';
import { inspectLakeState } from './lake/state.ts';
import { replayRefinery } from './refine/replay.ts';
import { getRiverConfig } from './shared/config.ts';
import { redactToString } from './shared/redact.ts';
import type { SourceEntry } from './shared/types.ts';
import { openCatalogDb, type CatalogDb, type D1DatabaseLike } from './publish/catalog-db.ts';
import { GATEWAY_AUTHORITY, publishResources } from './publish/gateway.ts';
import { migrateCatalogDb } from './publish/migrator.ts';
import { createResourceSchemaCheck, exportCatalogSnapshot } from './publish/snapshot-export.ts';
import { executeAccountableRun } from './ops/pipeline-run.ts';
import { buildReviewQueue, renderHumanReviewQueueMarkdown, saveReviewQueueAtomic, type ResourceLike } from './ops/review-queue.ts';
import { runCadenceSimulation } from './ops/cadence-sim.ts';

export interface ParsedCliArgs {
  command: string;
  local: boolean;
  dryRun: boolean;
  json: boolean;
  includeGithub: boolean;
  resetCursor: boolean;
  outDir: string | null;
  lakePath: string | null;
  catalogPath: string | null;
  d1Config: string | null;
  remoteD1: boolean;
  contentDir: string | null;
  clock: string | null;
  budget: number;
  sources: string[] | null;
  maxItems: number;
  resumeToken: string | null;
  queuePath: string | null;
  days: number;
  dailyCapacity: number;
}

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const command = argv[0] ?? 'state';
  const out: ParsedCliArgs = {
    command,
    local: false,
    dryRun: false,
    json: false,
    includeGithub: false,
    resetCursor: false,
    outDir: null,
    lakePath: null,
    catalogPath: null,
    d1Config: null,
    remoteD1: false,
    contentDir: null,
    clock: null,
    budget: 40,
    sources: null,
    maxItems: 50,
    resumeToken: null,
    queuePath: null,
    days: 35,
    dailyCapacity: 10
  };

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--local') out.local = true;
    else if (arg === '--dry-run') out.dryRun = true;
    else if (arg === '--json') out.json = true;
    else if (arg === '--github') out.includeGithub = true;
    else if (arg === '--reset-cursor') out.resetCursor = true;
    else if (arg === '--remote-d1') out.remoteD1 = true;
    else if (arg === '--d1-config' && argv[i + 1]) {
      out.d1Config = argv[i + 1];
      i += 1;
    } else if ((arg === '--out-dir' || arg === '--out') && argv[i + 1]) {
      out.outDir = argv[i + 1];
      i += 1;
    } else if (arg === '--lake-db' && argv[i + 1]) {
      out.lakePath = argv[i + 1];
      i += 1;
    } else if (arg === '--catalog-db' && argv[i + 1]) {
      out.catalogPath = argv[i + 1];
      i += 1;
    } else if (arg === '--content-dir' && argv[i + 1]) {
      out.contentDir = argv[i + 1];
      i += 1;
    } else if (arg === '--clock' && argv[i + 1]) {
      out.clock = argv[i + 1];
      i += 1;
    } else if (arg === '--budget' && argv[i + 1]) {
      out.budget = Math.max(1, Number(argv[i + 1]) || 40);
      i += 1;
    } else if (arg === '--sources' && argv[i + 1]) {
      out.sources = argv[i + 1].split(',').map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (arg === '--max-items' && argv[i + 1]) {
      out.maxItems = Math.max(1, Number(argv[i + 1]) || 50);
      i += 1;
    } else if (arg === '--resume-token' && argv[i + 1]) {
      out.resumeToken = argv[i + 1];
      i += 1;
    } else if (arg === '--queue-path' && argv[i + 1]) {
      out.queuePath = argv[i + 1];
      i += 1;
    } else if (arg === '--days' && argv[i + 1]) {
      out.days = Math.max(1, Number(argv[i + 1]) || 35);
      i += 1;
    } else if (arg === '--daily-capacity' && argv[i + 1]) {
      out.dailyCapacity = Math.max(1, Number(argv[i + 1]) || 10);
      i += 1;
    }
  }
  return out;
}

function loadSourceRegistryMap(contentDir: string): Map<string, SourceEntry> {
  const map = new Map<string, SourceEntry>();
  const regPath = path.join(contentDir, 'sources.registry.json');
  if (!fs.existsSync(regPath)) return map;
  const parsed = JSON.parse(fs.readFileSync(regPath, 'utf8')) as { sources?: SourceEntry[] };
  for (const s of parsed.sources ?? []) {
    map.set(s.source_id, s);
  }
  return map;
}

async function openConfiguredLake(args: ParsedCliArgs): Promise<LakeDb | null> {
  const cfg = getRiverConfig({
    contentDir: args.contentDir ?? undefined
  });
  if (args.local || args.lakePath) {
    const localFile = args.lakePath ?? path.join(cfg.rootDir, '.river-local', 'lake.sqlite');
    fs.mkdirSync(path.dirname(localFile), { recursive: true });
    const db = await openLakeDb({ driver: 'node-sqlite', url: localFile });
    await migrateLake(db);
    return db;
  }
  if (!cfg.lakeUrl) return null;
  const db = await openLakeDb({
    driver: cfg.lakeUrl.startsWith('file:') || cfg.lakeUrl === ':memory:' ? 'node-sqlite' : 'libsql',
    url: cfg.lakeUrl,
    authToken: cfg.lakeAuthToken
  });
  await migrateLake(db);
  return db;
}

async function openConfiguredCatalog(args: ParsedCliArgs): Promise<CatalogDb | null> {
  const cfg = getRiverConfig();
  if (args.remoteD1 && (!args.d1Config || args.local || args.catalogPath)) {
    throw new Error('--remote-d1 requires --d1-config and cannot be combined with --local or --catalog-db');
  }
  if (args.d1Config) {
    const { getPlatformProxy, unstable_readConfig } = await import('wrangler');
    const config = unstable_readConfig({ config: args.d1Config });
    const binding = config.d1_databases.find((database) => database.binding === 'RIVER_CATALOG_DB');
    if (!binding || (args.remoteD1 && (!binding.remote || !binding.database_id || /^0+-0+-0+-0+-0+$/.test(binding.database_id)))) {
      throw new Error('Configure the RIVER_CATALOG_DB binding before opening the catalog');
    }

    const proxy = await getPlatformProxy<{ RIVER_CATALOG_DB: D1DatabaseLike }>({
      configPath: args.d1Config,
      remoteBindings: args.remoteD1,
      envFiles: [],
      persist: { path: path.join(cfg.rootDir, '.river-local', 'd1-proxy') }
    });
    try {
      const db = await openCatalogDb({ d1: proxy.env.RIVER_CATALOG_DB });
      if (!args.remoteD1) await migrateCatalogDb(db);
      return { ...db, close: async () => { await proxy.dispose(); } };
    } catch (error) {
      await proxy.dispose();
      throw error;
    }
  }
  if (args.local || args.catalogPath) {
    const localFile = args.catalogPath ?? path.join(cfg.rootDir, '.river-local', 'catalog.sqlite');
    fs.mkdirSync(path.dirname(localFile), { recursive: true });
    const db = await openCatalogDb({ url: localFile });
    await migrateCatalogDb(db);
    return db;
  }
  const envUrl = process.env.RIVER_CATALOG_URL ?? null;
  if (!envUrl) return null;
  fs.mkdirSync(path.dirname(envUrl), { recursive: true });
  const db = await openCatalogDb({ url: envUrl });
  await migrateCatalogDb(db);
  return db;
}

export async function runRiverCli(argv: readonly string[]): Promise<{ ok: boolean; data: unknown }> {
  const args = parseCliArgs(argv);
  const cfg = getRiverConfig({
    contentDir: args.contentDir ?? undefined
  });
  const nowIso = args.clock ? new Date(args.clock).toISOString() : new Date().toISOString();

  if (args.command === 'dry-run' || args.command === 'replay') {
    const outDir = args.outDir
      ? path.resolve(args.outDir)
      : path.join(cfg.rootDir, '.river-local', 'runs', `${args.command}-${nowIso.slice(0, 10)}`);
    const queuePath = args.queuePath
      ? path.resolve(args.queuePath)
      : path.join(outDir, 'review-queue.json');
    const summary = executeAccountableRun({
      mode: args.command,
      rootDir: cfg.rootDir,
      clock: nowIso,
      budget: args.budget,
      sourcesFilter: args.sources,
      maxItems: args.maxItems,
      outDir,
      resumeToken: args.resumeToken,
      queuePath
    });
    return { ok: summary.status !== 'failed', data: summary };
  }

  if (args.command === 'plan-reviews') {
    const snap = JSON.parse(
      fs.readFileSync(path.join(cfg.rootDir, 'data', 'freebies', 'catalog.snapshot.json'), 'utf8')
    ) as { resources: ResourceLike[] };
    const queue = buildReviewQueue(snap.resources, { now: nowIso });
    const outDir = args.outDir ? path.resolve(args.outDir) : path.join(cfg.rootDir, '.river-local', 'ops');
    const queuePath = args.queuePath ? path.resolve(args.queuePath) : path.join(outDir, 'review-queue.json');
    saveReviewQueueAtomic(queuePath, queue);
    const mdPath = path.join(outDir, 'review-queue.md');
    fs.writeFileSync(mdPath, renderHumanReviewQueueMarkdown(queue, 80), 'utf8');
    return {
      ok: true,
      data: {
        clock_iso: queue.clock_iso,
        cohorts: queue.cohorts,
        daily_capacity_required: queue.daily_capacity_required,
        queue_json: queuePath,
        queue_md: mdPath,
        top_10: queue.packets.slice(0, 10).map((p) => ({
          stable_id: p.stable_id,
          planned_day: p.planned_review_day,
          formal_due: p.formal_review_due_at,
          score: p.consequence_score,
          reasons: p.reason_codes
        }))
      }
    };
  }

  if (args.command === 'simulate-cadence') {
    const snap = JSON.parse(
      fs.readFileSync(path.join(cfg.rootDir, 'data', 'freebies', 'catalog.snapshot.json'), 'utf8')
    ) as { resources: Array<{ stable_id: string; source_id: string; access: { class: string }; verification: { last_verified_at: string } }> };
    const report = runCadenceSimulation(snap.resources, {
      startIso: nowIso,
      durationDays: args.days,
      dailyReviewCapacity: args.dailyCapacity,
      requestCapPerRun: args.budget,
      faults: {
        outageStartDay: 6,
        outageDurationDays: 3,
        rateLimit429Days: [11, 22],
        permissionChangeDay: 14,
        permissionChangeSourceId: 'mcstumble',
        stuckReviewDay: 4,
        missedReleaseDay: 18
      }
    });
    if (args.outDir) {
      const outDir = path.resolve(args.outDir);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, `cadence-sim-${args.days}d.json`), `${JSON.stringify(report, null, 2)}\n`);
    }
    return { ok: true, data: report.summary };
  }

  let lakeDb: LakeDb | null = null;
  let catalogDb: CatalogDb | null = null;

  try {
    lakeDb = await openConfiguredLake(args);
    if (args.command === 'publish' || args.command === 'export-snapshot' || args.command === 'state') {
      catalogDb = await openConfiguredCatalog(args);
    }

    if (args.command === 'ingest') {
      if (!lakeDb) {
        return {
          ok: false,
          data: { status: 'skipped_not_configured', error: 'Lake DB not configured (pass --local or set TURSO_DATABASE_URL).' }
        };
      }
      const runId = `ingest-${Date.now()}`;
      await startRun(lakeDb, runId, 'ingest', nowIso);
      try {
        const curated = new CuratedAdapter();
        const curatedRes = await curated.ingest({
          db: lakeDb,
          contentDir: cfg.contentDir,
          schemasDir: cfg.schemasDir,
          now: nowIso
        });
        let githubRes = null;
        if (args.includeGithub) {
          const gh = new GitHubAdapter();
          const sources = loadSourceRegistryMap(cfg.contentDir);
          const ghSource = Array.from(sources.values()).find((s) => s.kind === 'github_api') ?? null;
          githubRes = await gh.ingest({
            db: lakeDb,
            source: ghSource,
            githubToken: cfg.githubToken,
            githubApiBaseUrl: cfg.githubApiBaseUrl,
            now: nowIso
          });
        }
        const success = curatedRes.status === 'ok' && (!githubRes || githubRes.status === 'ok');
        const summary = { status: success ? 'ok' : 'incomplete', curated: curatedRes, github: githubRes };
        await finishRun(lakeDb, runId, success ? 'ok' : 'failed', summary);
        return { ok: success, data: summary };
      } catch (err) {
        await finishRun(lakeDb, runId, 'failed', { error: redactToString(err) });
        throw err;
      }
    }

    if (args.command === 'refine') {
      if (!lakeDb) {
        return {
          ok: false,
          data: { status: 'skipped_not_configured', error: 'Lake DB not configured (pass --local or set TURSO_DATABASE_URL).' }
        };
      }
      const runId = `refine-${Date.now()}`;
      await startRun(lakeDb, runId, 'refine', nowIso);
      try {
        const sourceRegistry = loadSourceRegistryMap(cfg.contentDir);
        const result = await replayRefinery(lakeDb, {
          policyVersion: cfg.policyVersion,
          batchSize: cfg.replayBatchSize,
          now: nowIso,
          runId,
          sourceRegistry,
          resetCursor: args.resetCursor
        });
        await finishRun(lakeDb, runId, 'ok', result);
        return { ok: true, data: result };
      } catch (err) {
        await finishRun(lakeDb, runId, 'failed', { error: redactToString(err) });
        throw err;
      }
    }

    if (args.command === 'publish') {
      const result = await publishResources(lakeDb, catalogDb, {
        authority: GATEWAY_AUTHORITY,
        dryRun: args.dryRun,
        sourceRegistry: loadSourceRegistryMap(cfg.contentDir),
        validateResource: createResourceSchemaCheck(cfg.schemasDir),
        leaseTtlSeconds: cfg.leaseTtlSeconds,
        now: nowIso
      });
      return { ok: result.status !== 'skipped_not_configured', data: result };
    }

    if (args.command === 'export-snapshot') {
      if (!catalogDb) {
        return {
          ok: false,
          data: { status: 'skipped_not_configured', error: 'Catalog DB not configured (pass --local or set RIVER_CATALOG_URL).' }
        };
      }
      const outDir = args.outDir ? path.resolve(args.outDir) : path.join(cfg.rootDir, 'data', 'freebies');
      const result = await exportCatalogSnapshot(catalogDb, lakeDb, {
        outDir,
        schemasDir: cfg.schemasDir,
        now: nowIso
      });
      return {
        ok: true,
        data: {
          status: 'ok',
          catalogVersion: result.snapshot.catalog_version,
          activeResources: result.snapshot.resources.length,
          unavailableCount: result.snapshot.unavailable.length,
          snapshotPath: result.snapshotPath,
          versionPath: result.versionPath,
          snapshotSha256: result.snapshotSha256
        }
      };
    }

    if (args.command === 'state') {
      const lakeState = await inspectLakeState(lakeDb, nowIso);
      let catalogMeta: Record<string, unknown> | null = null;
      if (catalogDb) {
        const metaRes = await catalogDb.executeRead(
          'SELECT catalog_version, pipeline_status, paused, last_success_at, last_attempt_at FROM catalog_meta WHERE id = 1'
        );
        catalogMeta = metaRes.rows[0] ?? null;
      }
      return {
        ok: lakeState.ok || catalogMeta !== null,
        data: { lake: lakeState, catalog: catalogMeta }
      };
    }

    throw new Error(`Unknown river command: ${args.command}`);
  } finally {
    if (lakeDb) await lakeDb.close();
    if (catalogDb) await catalogDb.close();
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  runRiverCli(process.argv.slice(2))
    .then((res) => {
      console.log(JSON.stringify(res.data, null, 2));
      if (!res.ok) process.exitCode = 1;
    })
    .catch((err) => {
      console.error(redactToString(err));
      process.exitCode = 1;
    });
}
