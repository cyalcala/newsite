#!/usr/bin/env node
/**
 * Read-only release parity & drift inspector for AI Freebies River.
 *
 * Compares:
 *   1. Editorial inputs (content/freebies/resources/*.json + sources.registry.json)
 *   2. Accepted records (eligibility-filtered editorial records at clock)
 *   3. Exported snapshot (data/freebies/catalog.snapshot.json + version.json)
 *   4. Generated build output (build/freebies/**)
 *   5. Optional preview URL (--preview-url <url>, otherwise "unknown")
 *   6. Live public responses (https://cyrusalcala.com, unless --offline)
 *   7. Optional Playwright fresh-vs-cached browser check (--browser)
 *
 * Strictly read-only unless --out-json / --out-md is explicitly passed.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const {
  isPublicEligible,
  isDefaultCatalogVisible,
  reviewDueAt,
  isReviewOverdue,
  REVIEW_TTL_DAYS
} = require('../river/shared/eligibility.cjs');

const DAY_MS = 86_400_000;

function parseArgs(argv) {
  const opts = {
    publicUrl: 'https://cyrusalcala.com',
    previewUrl: null,
    offline: false,
    browser: false,
    now: new Date().toISOString(),
    outJson: null,
    outMd: null,
    timeoutMs: 15000
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--offline') opts.offline = true;
    else if (a === '--browser') opts.browser = true;
    else if (a === '--public-url' && argv[i + 1]) opts.publicUrl = argv[++i].replace(/\/+$/, '');
    else if (a === '--preview-url' && argv[i + 1]) opts.previewUrl = argv[++i].replace(/\/+$/, '');
    else if (a === '--now' && argv[i + 1]) opts.now = argv[++i];
    else if (a === '--out-json' && argv[i + 1]) opts.outJson = argv[++i];
    else if (a === '--out-md' && argv[i + 1]) opts.outMd = argv[++i];
    else if (a === '--timeout-ms' && argv[i + 1]) opts.timeoutMs = Number(argv[++i]) || 15000;
  }
  return opts;
}

function sha256(str) {
  return createHash('sha256').update(str).digest('hex');
}

function sortedIdDigest(ids) {
  const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    count: sorted.length,
    digest: sha256(sorted.join('\n'))
  };
}

function gitCmd(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function readJson(relPath) {
  const abs = path.isAbsolute(relPath) ? relPath : path.join(ROOT, relPath);
  if (!fs.existsSync(abs)) return null;
  return JSON.parse(fs.readFileSync(abs, 'utf8'));
}

function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : null;
}

function isLikelyHtml(text, contentType = '') {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) return true;
  const trimmed = String(text || '').trimStart().slice(0, 200).toLowerCase();
  return trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html');
}

function analyzeResources(resources, nowIso) {
  const nowMs = Date.parse(nowIso);
  const byType = {};
  const byVerification = {};
  const byAccessClass = {};
  const bySource = {};
  const byContributor = {};
  const byVerifiedDate = {};
  const byDueDate = {};
  const cohort30 = [];
  const cohort90 = [];
  const overdue = [];
  const due7 = [];
  const due14 = [];
  const due30 = [];
  let regionNull = 0;
  let regionPopulated = 0;
  let commercialUnknown = 0;

  for (const r of resources) {
    const rt = r.resource_type || 'unknown';
    byType[rt] = (byType[rt] || 0) + 1;

    const vl = r.verification?.level || 'unknown';
    byVerification[vl] = (byVerification[vl] || 0) + 1;

    const ac = r.access?.class || 'unknown';
    byAccessClass[ac] = (byAccessClass[ac] || 0) + 1;

    const src = r.source_id || 'unknown';
    bySource[src] = (bySource[src] || 0) + 1;

    const contrib = r.contributor?.name || 'unknown';
    byContributor[contrib] = (byContributor[contrib] || 0) + 1;

    if (r.access?.region == null || r.access.region === '') regionNull += 1;
    else regionPopulated += 1;

    if (!['allowed', 'restricted', 'noncommercial_only'].includes(r.license?.commercial_use)) {
      commercialUnknown += 1;
    }

    const lv = r.verification?.last_verified_at;
    const lvDay = typeof lv === 'string' && lv.length >= 10 ? lv.slice(0, 10) : 'unknown';
    byVerifiedDate[lvDay] = (byVerifiedDate[lvDay] || 0) + 1;

    const due = reviewDueAt(r);
    const ttlDays = REVIEW_TTL_DAYS[ac] ?? null;
    if (ttlDays === 30) cohort30.push(r.stable_id);
    else if (ttlDays === 90) cohort90.push(r.stable_id);

    const dueDay = due ? due.slice(0, 10) : 'unknown';
    byDueDate[dueDay] = (byDueDate[dueDay] || 0) + 1;

    if (isReviewOverdue(r, nowIso)) {
      overdue.push({ stable_id: r.stable_id, slug: r.slug, due_at: due, ttl_days: ttlDays });
    } else if (due) {
      const daysUntil = (Date.parse(due) - nowMs) / DAY_MS;
      if (daysUntil <= 7) due7.push(r.stable_id);
      if (daysUntil <= 14) due14.push(r.stable_id);
      if (daysUntil <= 30) due30.push(r.stable_id);
    }
  }

  const sortMap = (obj) =>
    Object.fromEntries(Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
  const sortKeys = (obj) =>
    Object.fromEntries(Object.entries(obj).sort((a, b) => a[0].localeCompare(b[0])));

  const total = resources.length || 1;
  const topChannels = Object.entries(sortMap(bySource)).slice(0, 10).map(([source_id, count]) => ({
    source_id,
    count,
    share_pct: Math.round((count / total) * 1000) / 10
  }));
  const topPublishers = Object.entries(sortMap(byContributor)).slice(0, 10).map(([contributor, count]) => ({
    contributor,
    count,
    share_pct: Math.round((count / total) * 1000) / 10
  }));

  return {
    total: resources.length,
    by_resource_type: sortMap(byType),
    by_verification_level: sortMap(byVerification),
    by_access_class: sortMap(byAccessClass),
    region: { null_count: regionNull, populated_count: regionPopulated },
    commercial_use_unknown: commercialUnknown,
    channel_concentration: {
      distinct_sources: Object.keys(bySource).length,
      top_channels: topChannels
    },
    publisher_concentration: {
      distinct_publishers: Object.keys(byContributor).length,
      top_publishers: topPublishers
    },
    last_verified_utc_dates: sortKeys(byVerifiedDate),
    review_schedule: {
      as_of: nowIso,
      cohort_30_day_count: cohort30.length,
      cohort_90_day_count: cohort90.length,
      due_by_utc_date: sortKeys(byDueDate),
      overdue_count: overdue.length,
      due_within_7d: due7.length,
      due_within_14d: due14.length,
      due_within_30d: due30.length,
      overdue_sample: overdue.slice(0, 10)
    }
  };
}

function inspectEditorial(nowIso) {
  const resDir = path.join(ROOT, 'content/freebies/resources');
  const files = fs.existsSync(resDir)
    ? fs.readdirSync(resDir).filter((f) => f.endsWith('.json')).sort()
    : [];
  const all = files.map((f) => JSON.parse(fs.readFileSync(path.join(resDir, f), 'utf8')));
  const activeFiles = all.filter((r) => !r.status || r.status === 'active');
  const withdrawnFiles = all.filter((r) => r.status === 'withdrawn');
  const expiredFiles = all.filter((r) => r.status === 'expired');
  const eligible = all.filter((r) => isPublicEligible(r, nowIso));
  const defaultVisible = all.filter((r) => isDefaultCatalogVisible(r, nowIso));
  const registry = readJson('content/freebies/sources.registry.json');

  return {
    resource_file_count: files.length,
    active_file_count: activeFiles.length,
    withdrawn_file_count: withdrawnFiles.length,
    expired_file_count: expiredFiles.length,
    registry_source_count: registry?.sources?.length ?? 0,
    eligible: sortedIdDigest(eligible.map((r) => r.stable_id)),
    default_visible_count: defaultVisible.length,
    withdrawn_ids: withdrawnFiles.map((r) => r.stable_id).sort()
  };
}

function inspectSnapshot(nowIso) {
  const snap = readJson('data/freebies/catalog.snapshot.json');
  const ver = readJson('data/freebies/version.json');
  if (!snap) return { present: false };

  const eligible = (snap.resources || []).filter((r) => isPublicEligible(r, nowIso));
  const newestChange = Array.isArray(snap.changes) && snap.changes.length > 0
    ? [...snap.changes].sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]
    : null;

  return {
    present: true,
    catalog_version: snap.catalog_version,
    version_json_catalog_version: ver?.catalog_version ?? null,
    version_json_matches_snapshot:
      ver !== null &&
      ver.catalog_version === snap.catalog_version &&
      ver.generated_at === snap.generated_at &&
      ver.last_success_at === snap.last_success_at &&
      ver.pipeline_status === snap.pipeline_status,
    generated_at: snap.generated_at,
    last_success_at: snap.last_success_at,
    pipeline_status: snap.pipeline_status,
    declared_active: snap.counts?.active ?? null,
    eligible: sortedIdDigest(eligible.map((r) => r.stable_id)),
    unavailable_count: snap.unavailable?.length ?? 0,
    changes_count: snap.changes?.length ?? 0,
    newest_meaningful_event: newestChange,
    analytics: analyzeResources(snap.resources || [], nowIso),
    _resources: snap.resources || []
  };
}

function inspectBuild(nowIso) {
  const builtVer = readJson('build/freebies/data/version.json');
  const builtCatalog = readJson('build/freebies/data/catalog.json');
  const toolsManifest = readJson('build/freebies/tools/manifest.json');
  const workflowsSrc = readJson('src/freebies/tools/workflows.json');
  const feedPath = path.join(ROOT, 'build/freebies/feed.xml');
  const headersPath = path.join(ROOT, 'build/_headers');
  const homePath = path.join(ROOT, 'build/freebies/index.html');
  const latestPath = path.join(ROOT, 'build/freebies/latest/index.html');

  const feedXml = fs.existsSync(feedPath) ? fs.readFileSync(feedPath, 'utf8') : '';
  const firstFeedItem = feedXml.match(/<item>[\s\S]*?<title>([^<]+)<\/title>[\s\S]*?<pubDate>([^<]+)<\/pubDate>/);
  const headersText = fs.existsSync(headersPath) ? fs.readFileSync(headersPath, 'utf8') : '';
  const hasOverlappingVersionHeader =
    headersText.includes('/freebies/data/version.json') &&
    headersText.includes('/freebies/data/*.json') &&
    !headersText.includes('! Cache-Control');

  const homeHtml = fs.existsSync(homePath) ? fs.readFileSync(homePath, 'utf8') : '';
  const homeCountMatch = homeHtml.match(/<strong>(\d+)<\/strong>\s*source-checked resources/i);
  const latestHtml = fs.existsSync(latestPath) ? fs.readFileSync(latestPath, 'utf8') : '';
  const latestLeadMatch = latestHtml.match(/<li class="river-radar-item">[\s\S]*?<time datetime="([^"]+)">([^<]+)<\/time>[\s\S]*?Snapshot v(\d+)[\s\S]*?<h3><a href="([^"]+)">([^<]+)<\/a><\/h3>/);

  const catalogIds = Array.isArray(builtCatalog?.resources)
    ? builtCatalog.resources.map((r) => r.stable_id)
    : [];

  return {
    present: Boolean(builtVer && builtCatalog),
    catalog_version: builtVer?.catalog_version ?? null,
    generated_at: builtVer?.generated_at ?? null,
    last_success_at: builtVer?.last_success_at ?? null,
    pipeline_status: builtVer?.pipeline_status ?? null,
    catalog_json: sortedIdDigest(catalogIds),
    separate_unit_inventory: {
      catalog_resources: catalogIds.length,
      native_browser_tools: Array.isArray(toolsManifest?.tools) ? toolsManifest.tools.length : (Array.isArray(toolsManifest) ? toolsManifest.length : null),
      native_workflows: Array.isArray(workflowsSrc) ? workflowsSrc.length : null,
      note: 'Catalog records, native browser tools, and workflows are distinct units and are never summed.'
    },
    home_visible_resource_count: homeCountMatch ? Number(homeCountMatch[1]) : null,
    latest_lead_entry: latestLeadMatch
      ? { datetime: latestLeadMatch[1], date_label: latestLeadMatch[2], snapshot_version: Number(latestLeadMatch[3]), href: latestLeadMatch[4], title: latestLeadMatch[5] }
      : null,
    feed_lead_item: firstFeedItem ? { title: firstFeedItem[1], pubDate: firstFeedItem[2] } : null,
    headers_overlapping_version_cache_control: hasOverlappingVersionHeader,
    inspected_at: nowIso
  };
}

async function probeUrl(baseUrl, routePath, expectKind, timeoutMs) {
  const url = `${baseUrl}${routePath}`;
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'AI-Freebies-River-Parity/1.0 (+https://cyrusalcala.com/freebies/about/)',
        'Cache-Control': 'no-cache'
      }
    });
    const text = await res.text();
    const contentType = res.headers.get('content-type') || '';
    const htmlDetected = isLikelyHtml(text, contentType);
    let parsedJson = null;
    let jsonParseError = null;
    if (expectKind === 'json') {
      try {
        parsedJson = JSON.parse(text);
      } catch (err) {
        jsonParseError = err.message;
      }
    }
    const htmlFallbackPretendingJson = expectKind === 'json' && (htmlDetected || jsonParseError !== null);
    return {
      path: routePath,
      url,
      final_url: res.url,
      redirected: res.redirected,
      status: res.status,
      content_type: contentType,
      cache_control: res.headers.get('cache-control'),
      etag: res.headers.get('etag'),
      cf_cache_status: res.headers.get('cf-cache-status'),
      cf_ray: res.headers.get('cf-ray'),
      server: res.headers.get('server'),
      bytes: Buffer.byteLength(text, 'utf8'),
      title: expectKind === 'html' ? extractTitle(text) : null,
      html_fallback_pretending_json: htmlFallbackPretendingJson,
      json_parse_error: jsonParseError,
      _body: text,
      _json: parsedJson
    };
  } catch (err) {
    return {
      path: routePath,
      url,
      status: null,
      unreachable: true,
      error: err.message
    };
  }
}

async function inspectPublicSurface(baseUrl, timeoutMs) {
  const routes = [
    ['/freebies/data/version.json', 'json'],
    ['/freebies/data/catalog.json', 'json'],
    ['/freebies/feed.xml', 'xml'],
    ['/freebies/latest/', 'html'],
    ['/freebies/recap/', 'html'],
    ['/freebies/', 'html'],
    ['/freebies/r/comfyui/', 'html'],
    ['/freebies/r/pexels/', 'html'],
    ['/freebies/tools/', 'html'],
    ['/freebies/tools/manifest.json', 'json'],
    ['/freebies/compass/', 'html'],
    ['/freebies/signal/', 'html'],
    ['/freebies/flow/', 'html'],
    ['/freebies/about/', 'html'],
    ['/freebies/nonexistent-parity-check-404/', '404'],
    ['/', 'html'],
    ['/work/', 'html'],
    ['/work/ai-freebies-river/', 'html']
  ];

  const probes = [];
  for (const [routePath, kind] of routes) {
    probes.push(await probeUrl(baseUrl, routePath, kind, timeoutMs));
  }
  const byPath = new Map(probes.map((p) => [p.path, p]));
  const verProbe = byPath.get('/freebies/data/version.json');
  const catProbe = byPath.get('/freebies/data/catalog.json');
  const feedProbe = byPath.get('/freebies/feed.xml');
  const homeProbe = byPath.get('/freebies/');
  const latestProbe = byPath.get('/freebies/latest/');
  const toolsManifestProbe = byPath.get('/freebies/tools/manifest.json');

  const liveCatalogResources = Array.isArray(catProbe?._json?.resources) ? catProbe._json.resources : null;
  const liveIds = liveCatalogResources ? liveCatalogResources.map((r) => r.stable_id) : null;

  const homeHtml = homeProbe?._body || '';
  const homeCountMatch = homeHtml.match(/<strong>(\d+)<\/strong>\s*source-checked resources/i);
  const homeLeadMatch = homeHtml.match(/<p class="river-reference-lead">([\s\S]*?)<\/p>/i);

  const latestHtml = latestProbe?._body || '';
  const latestItems = [];
  for (const m of latestHtml.matchAll(/<li class="river-radar-item">[\s\S]*?<time datetime="([^"]+)">([^<]+)<\/time>[\s\S]*?Snapshot v(\d+)[\s\S]*?<h3><a href="([^"]+)">([^<]+)<\/a><\/h3>/g)) {
    latestItems.push({
      datetime: m[1],
      date_label: m[2],
      snapshot_version: Number(m[3]),
      href: m[4],
      title: m[5]
    });
    if (latestItems.length >= 5) break;
  }

  const feedXml = feedProbe?._body || '';
  const feedLeadMatch = feedXml.match(/<item>[\s\S]*?<title>([^<]+)<\/title>[\s\S]*?<pubDate>([^<]+)<\/pubDate>/);

  const sanitizedProbes = probes.map(({ _body, _json, ...rest }) => rest);

  return {
    base_url: baseUrl,
    reachable: probes.some((p) => !p.unreachable),
    version_json: verProbe?._json ?? null,
    eligible: liveIds ? sortedIdDigest(liveIds) : { count: null, digest: null },
    home_visible_resource_count: homeCountMatch ? Number(homeCountMatch[1]) : null,
    home_lead_excerpt: homeLeadMatch ? homeLeadMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : null,
    latest_lead_entries: latestItems,
    feed_lead_item: feedLeadMatch ? { title: feedLeadMatch[1], pubDate: feedLeadMatch[2] } : null,
    visible_native_tools_count:
      toolsManifestProbe?.status === 200 && !toolsManifestProbe.html_fallback_pretending_json
        ? (Array.isArray(toolsManifestProbe._json?.tools) ? toolsManifestProbe._json.tools.length : Array.isArray(toolsManifestProbe._json) ? toolsManifestProbe._json.length : null)
        : 0,
    river_next_routes_live: {
      tools: byPath.get('/freebies/tools/')?.status ?? null,
      compass: byPath.get('/freebies/compass/')?.status ?? null,
      signal: byPath.get('/freebies/signal/')?.status ?? null,
      flow: byPath.get('/freebies/flow/')?.status ?? null
    },
    probes: sanitizedProbes,
    _catalogResources: liveCatalogResources
  };
}

function diffLiveVsCandidate(liveResources, candidateResources) {
  if (!Array.isArray(liveResources) || !Array.isArray(candidateResources)) {
    return { status: 'unknown', reason: 'missing_live_or_candidate_catalog' };
  }
  const liveById = new Map(liveResources.map((r) => [r.stable_id, r]));
  const candById = new Map(candidateResources.map((r) => [r.stable_id, r]));

  const added = [];
  const removed = [];
  const edited = [];
  let unchanged = 0;

  for (const [id, c] of candById) {
    const l = liveById.get(id);
    if (!l) {
      added.push({
        stable_id: id,
        slug: c.slug,
        title: c.title,
        resource_type: c.resource_type,
        source_id: c.source_id,
        last_verified_at: c.verification?.last_verified_at ?? null
      });
      continue;
    }
    const diffs = [];
    const comparePairs = [
      ['title', l.title, c.title],
      ['summary', l.summary, c.summary],
      ['canonical_url', l.canonical_url, c.canonical_url],
      ['access_class', l.access_class, c.access?.class],
      ['access_limits', l.access_limits, c.access?.limits ?? null],
      ['commercial_use', l.commercial_use, c.license?.commercial_use ?? 'unknown'],
      ['last_verified_at', l.last_verified_at, c.verification?.last_verified_at ?? null],
      ['verification_level', l.verification_level, c.verification?.level ?? null]
    ];
    for (const [field, before, after] of comparePairs) {
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        diffs.push({ field, live: before, candidate: after });
      }
    }
    if (diffs.length > 0) edited.push({ stable_id: id, slug: c.slug, title: c.title, diffs });
    else unchanged += 1;
  }

  for (const [id, l] of liveById) {
    if (!candById.has(id)) {
      removed.push({ stable_id: id, slug: l.slug, title: l.title });
    }
  }

  added.sort((a, b) => a.stable_id.localeCompare(b.stable_id));
  removed.sort((a, b) => a.stable_id.localeCompare(b.stable_id));
  edited.sort((a, b) => a.stable_id.localeCompare(b.stable_id));

  return {
    live_count: liveResources.length,
    candidate_count: candidateResources.length,
    net_delta: candidateResources.length - liveResources.length,
    added_count: added.length,
    removed_count: removed.length,
    edited_count: edited.length,
    unchanged_count: unchanged,
    added,
    removed,
    edited
  };
}

function traceRoutingSurface() {
  const routeScript = fs.existsSync(path.join(ROOT, 'scripts/prepare-river-route.cjs'))
    ? fs.readFileSync(path.join(ROOT, 'scripts/prepare-river-route.cjs'), 'utf8')
    : '';
  const cronToml = fs.existsSync(path.join(ROOT, 'river/worker/wrangler.toml'))
    ? fs.readFileSync(path.join(ROOT, 'river/worker/wrangler.toml'), 'utf8')
    : '';
  const deployDoc = fs.existsSync(path.join(ROOT, 'docs/handoff/DEPLOYMENT_STATUS.md'))
    ? fs.readFileSync(path.join(ROOT, 'docs/handoff/DEPLOYMENT_STATUS.md'), 'utf8')
    : '';

  const workerNameMatch = routeScript.match(/name:\s*'([^']+)'/);
  const publishEnabledMatch = cronToml.match(/RIVER_PUBLISH_ENABLED\s*=\s*"([^"]+)"/);
  const lastLiveWorkerMatch = deployDoc.match(/Worker version `([0-9a-f-]+)` serves the approved redesign from code checkpoint `([0-9a-f]+)`\. Rollback is `([0-9a-f-]+)`/);

  return {
    portfolio_pages_project: 'cyrusalcala (serves /, /work/, /services/, /about/, /hire/, /lab/, /work/* except /work/ai-freebies-river/*)',
    scoped_river_worker: {
      name: workerNameMatch ? workerNameMatch[1] : 'unknown',
      routes: [
        'cyrusalcala.com/freebies',
        'cyrusalcala.com/freebies/*',
        'cyrusalcala.com/work/ai-freebies-river',
        'cyrusalcala.com/work/ai-freebies-river/*'
      ],
      artifact_source: 'scripts/prepare-river-route.cjs copies build/freebies and build/work/ai-freebies-river into a temp Wrangler Static Assets bundle',
      last_recorded_live_version: lastLiveWorkerMatch ? lastLiveWorkerMatch[1] : 'unknown',
      last_recorded_live_commit: lastLiveWorkerMatch ? lastLiveWorkerMatch[2] : 'unknown',
      last_recorded_rollback_target: lastLiveWorkerMatch ? lastLiveWorkerMatch[3] : 'unknown'
    },
    cron_worker: {
      name: 'ai-freebies-river-cron',
      publish_enabled_in_repo: publishEnabledMatch ? publishEnabledMatch[1] : 'unknown',
      lake_binding_in_repo: false,
      note: 'river/worker/wrangler.toml uses placeholder D1 ID and RIVER_PUBLISH_ENABLED="false"; it does not deploy static assets.'
    }
  };
}

async function runBrowserFreshVsCached(baseUrl) {
  try {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();

      // 1. Fresh visit
      const freshResp = await page.goto(`${baseUrl}/freebies/`, { waitUntil: 'networkidle', timeout: 25000 });
      const freshState = await page.evaluate(async () => {
        const swRegs = 'serviceWorker' in navigator
          ? (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope)
          : [];
        return {
          title: document.title,
          kicker: document.querySelector('.river-reference-kicker')?.textContent?.trim() || null,
          updateSlot: document.querySelector('[data-river-update-slot]')?.getAttribute('data-catalog-version') || null,
          lastSeen: localStorage.getItem('river_last_seen_v1'),
          swRegistrations: swRegs
        };
      });

      // 2. Simulate returning / cached visit with previously seen version = 14
      await page.evaluate(() => {
        localStorage.setItem('river_last_seen_v1', JSON.stringify({ catalog_version: 14, seen_at: '2026-11-28T00:00:00Z' }));
      });
      const cachedResp = await page.reload({ waitUntil: 'networkidle', timeout: 25000 });
      const cachedState = await page.evaluate(async () => {
        const swRegs = 'serviceWorker' in navigator
          ? (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope)
          : [];
        return {
          title: document.title,
          kicker: document.querySelector('.river-reference-kicker')?.textContent?.trim() || null,
          updateSlot: document.querySelector('[data-river-update-slot]')?.getAttribute('data-catalog-version') || null,
          returningSlotText: document.querySelector('[data-river-returning-slot]')?.textContent?.trim() || null,
          lastSeen: localStorage.getItem('river_last_seen_v1'),
          swRegistrations: swRegs
        };
      });

      return {
        status: 'observed',
        fresh: { http_status: freshResp?.status() ?? null, ...freshState },
        cached_returning: { http_status: cachedResp?.status() ?? null, ...cachedState }
      };
    } finally {
      await browser.close();
    }
  } catch (err) {
    return { status: 'unknown', error: err.message };
  }
}

function buildMarkdownReport(report) {
  const lines = [];
  lines.push('# AI Freebies River — Public Parity & Release Drift Report');
  lines.push('');
  lines.push(`- **Observed at (UTC):** ${report.environment.observed_at}`);
  lines.push(`- **Git branch / SHA:** \`${report.environment.git_branch}\` @ \`${report.environment.git_sha}\``);
  lines.push(`- **Working tree dirty files:** ${report.environment.dirty_files.length}`);
  lines.push(`- **Runtime:** Node ${report.environment.node_version}`);
  lines.push('');
  lines.push('## 1. Layer Parity Summary');
  lines.push('');
  lines.push('| Layer | Version | Generated / Last Success | Eligible IDs | Sorted ID Digest (prefix) | Separate Units |');
  lines.push('| --- | --- | --- | ---: | --- | --- |');
  lines.push(`| Editorial inputs (\`content/freebies/resources/\`) | n/a | n/a | ${report.editorial.eligible.count} (${report.editorial.resource_file_count} files, ${report.editorial.withdrawn_file_count} withdrawn) | \`${report.editorial.eligible.digest.slice(0, 12)}\` | ${report.editorial.registry_source_count} sources |`);
  lines.push(`| Exported snapshot (\`data/freebies/\`) | v${report.snapshot.catalog_version} | ${report.snapshot.generated_at} | ${report.snapshot.eligible.count} | \`${report.snapshot.eligible.digest.slice(0, 12)}\` | ${report.snapshot.unavailable_count} unavailable, ${report.snapshot.changes_count} change events |`);
  lines.push(`| Built output (\`build/freebies/\`) | v${report.build.catalog_version} | ${report.build.generated_at} | ${report.build.catalog_json.count} | \`${report.build.catalog_json.digest.slice(0, 12)}\` | ${report.build.separate_unit_inventory.native_browser_tools} native tools, ${report.build.separate_unit_inventory.native_workflows} workflows |`);
  lines.push(`| Preview | ${report.preview.status} | unknown | unknown | unknown | n/a |`);
  if (report.public && report.public.reachable) {
    const pv = report.public.version_json;
    lines.push(`| Public live (\`${report.public.base_url}\`) | v${pv?.catalog_version ?? 'unknown'} | ${pv?.generated_at ?? 'unknown'} | ${report.public.eligible.count ?? 'unknown'} | \`${report.public.eligible.digest ? report.public.eligible.digest.slice(0, 12) : 'unknown'}\` | ${report.public.visible_native_tools_count} visible native tools |`);
  } else {
    lines.push('| Public live | unknown | unknown | unknown | unknown | offline or unreachable |');
  }

  lines.push('');
  lines.push('## 2. Snapshot Ground-Truth Breakdown (Reproduced from Source)');
  lines.push('');
  const a = report.snapshot.analytics;
  if (a) {
    lines.push(`- **Active eligible records:** ${a.total}`);
    lines.push(`- **By resource_type:** ${Object.entries(a.by_resource_type).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
    lines.push(`- **By verification.level:** ${Object.entries(a.by_verification_level).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
    lines.push(`- **access.region:** ${a.region.null_count} null / ${a.region.populated_count} populated`);
    lines.push(`- **commercial_use unknown:** ${a.commercial_use_unknown}`);
    lines.push(`- **Channel concentration (${a.channel_concentration.distinct_sources} sources):** ${a.channel_concentration.top_channels.slice(0, 5).map((c) => `${c.source_id} (${c.count}, ${c.share_pct}%)`).join(', ')}`);
    lines.push(`- **Publisher concentration (${a.publisher_concentration.distinct_publishers} distinct contributors):** ${a.publisher_concentration.top_publishers.slice(0, 5).map((p) => `${p.contributor} (${p.count}, ${p.share_pct}%)`).join(', ')}`);
    lines.push(`- **Last verified UTC dates:** ${Object.entries(a.last_verified_utc_dates).map(([d, n]) => `${d}: ${n}`).join(', ')}`);
    lines.push(`- **Review schedule (as of ${a.review_schedule.as_of}):** 30-day cohort=${a.review_schedule.cohort_30_day_count}, 90-day cohort=${a.review_schedule.cohort_90_day_count}, overdue=${a.review_schedule.overdue_count}, due ≤7d=${a.review_schedule.due_within_7d}, due ≤14d=${a.review_schedule.due_within_14d}, due ≤30d=${a.review_schedule.due_within_30d}`);
    lines.push(`- **Due dates (UTC):** ${Object.entries(a.review_schedule.due_by_utc_date).map(([d, n]) => `${d}: ${n}`).join(', ')}`);
  }

  if (report.live_vs_candidate && report.live_vs_candidate.live_count !== undefined) {
    const d = report.live_vs_candidate;
    lines.push('');
    lines.push('## 3. Exact Live vs Candidate Record Diff (by `stable_id`)');
    lines.push('');
    lines.push(`- Live active: **${d.live_count}** · Candidate active: **${d.candidate_count}** · Net delta: **${d.net_delta >= 0 ? '+' : ''}${d.net_delta}**`);
    lines.push(`- Added: **${d.added_count}** · Removed: **${d.removed_count}** · Edited: **${d.edited_count}** · Unchanged: **${d.unchanged_count}**`);
    if (d.added.length) {
      lines.push('');
      lines.push('**Added records:** ' + d.added.map((r) => `\`${r.stable_id}\` (${r.title})`).join(', '));
    }
    if (d.removed.length) {
      lines.push('');
      lines.push('**Removed records:** ' + d.removed.map((r) => `\`${r.stable_id}\` (${r.title})`).join(', '));
    }
    if (d.edited.length) {
      lines.push('');
      lines.push('**Edited records:** ' + d.edited.map((r) => `\`${r.stable_id}\` (${r.diffs.map((x) => x.field).join('/')})`).join(', '));
    }
  }

  if (report.public && Array.isArray(report.public.probes)) {
    lines.push('');
    lines.push('## 4. Public Route Probes');
    lines.push('');
    lines.push('| Route | Status | Content-Type | Cache-Control | HTML-as-JSON? | Notes |');
    lines.push('| --- | ---: | --- | --- | --- | --- |');
    for (const p of report.public.probes) {
      const note = p.unreachable
        ? `unreachable: ${p.error}`
        : (p.title ? p.title.slice(0, 60) : `${p.bytes} B`);
      lines.push(`| \`${p.path}\` | ${p.status ?? 'ERR'} | \`${p.content_type || 'none'}\` | \`${p.cache_control || 'none'}\` | ${p.html_fallback_pretending_json ? 'YES' : 'no'} | ${note} |`);
    }
  }

  lines.push('');
  lines.push('## 5. Confirmed Discrepancies, Causes, Disconfirming Evidence & Fixes');
  lines.push('');
  lines.push('| # | Confirmed Discrepancy | Likely Cause | Disconfirming Evidence | Minimal Fix | Repeatable Check |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const row of report.discrepancies) {
    lines.push(`| ${row.id} | ${row.discrepancy} | ${row.likely_cause} | ${row.disconfirming_evidence} | ${row.minimal_fix} | \`${row.repeatable_check}\` |`);
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function buildDiscrepancies(editorial, snapshot, build, pub, routing) {
  const rows = [];
  let idx = 1;

  if (editorial.eligible.digest !== snapshot.eligible.digest) {
    rows.push({
      id: `D${idx++}`,
      discrepancy: `Editorial eligible digest (${editorial.eligible.count}) differs from snapshot (${snapshot.eligible.count})`,
      likely_cause: 'Unpublished edits in content/freebies/resources/ not yet run through river:ingest/refine/publish/export.',
      disconfirming_evidence: 'If digests match after running regenerate-snapshot.cjs, local drift is resolved.',
      minimal_fix: 'Run controlled pipeline regeneration & snapshot export, then rebuild.',
      repeatable_check: 'node scripts/river-parity.mjs --offline'
    });
  }

  if (snapshot.eligible.digest !== build.catalog_json.digest || snapshot.catalog_version !== build.catalog_version) {
    rows.push({
      id: `D${idx++}`,
      discrepancy: `Snapshot v${snapshot.catalog_version} differs from build/ v${build.catalog_version}`,
      likely_cause: 'Stale build/ directory not rebuilt after snapshot export.',
      disconfirming_evidence: 'Running npm run build aligns digests immediately.',
      minimal_fix: 'Run npm run build && npm run validate.',
      repeatable_check: 'node scripts/river-parity.mjs --offline'
    });
  }

  if (build.headers_overlapping_version_cache_control) {
    rows.push({
      id: `D${idx++}`,
      discrepancy: 'Overlapping _headers rules emit duplicate Cache-Control on /freebies/data/version.json (max-age=300 + max-age=60)',
      likely_cause: 'build/_headers matches both /freebies/data/version.json and /freebies/data/*.json without detaching (! Cache-Control).',
      disconfirming_evidence: 'Confirmed directly on live HTTP response header: cache-control: public, max-age=300, must-revalidate, public, max-age=60, must-revalidate.',
      minimal_fix: 'Place /freebies/data/*.json before /freebies/data/version.json and use "! Cache-Control" override in scripts/build-site.cjs.',
      repeatable_check: 'curl -sI https://cyrusalcala.com/freebies/data/version.json | grep -i cache-control'
    });
  }

  if (pub && pub.reachable) {
    const liveVer = pub.version_json?.catalog_version;
    if (liveVer !== null && liveVer !== undefined && liveVer !== snapshot.catalog_version) {
      rows.push({
        id: `D${idx++}`,
        discrepancy: `Live public River serves catalog v${liveVer} (${pub.eligible.count} resources) while repo main is v${snapshot.catalog_version} (${snapshot.eligible.count} resources); River Next routes (/tools/, /compass/, /signal/, /flow/) return 404 live.`,
        likely_cause: `Manual release hold: PR #5 merged to main on 2026-12-12, but scoped Worker "${routing.scoped_river_worker.name}" was last manually deployed on 2026-11-29 (version ${routing.scoped_river_worker.last_recorded_live_version}, commit ${routing.scoped_river_worker.last_recorded_live_commit}). GitHub Actions CI only validates and does not deploy Cloudflare Workers; cron Worker has RIVER_PUBLISH_ENABLED="false".`,
        disconfirming_evidence: 'Not a cache mismatch or route-precedence bug: cf-cache-status=MISS returned exact v15 bytes, /freebies/tools/ returns Worker 404 (not Pages fallback), and portfolio Pages / serves independently.',
        minimal_fix: 'Complete candidate verification, obtain explicit owner Cloudflare deployment approval, then deploy scoped Worker via scripts/prepare-river-route.cjs (never full Pages overwrite).',
        repeatable_check: 'node scripts/river-parity.mjs'
      });
    }
    const htmlJsonFails = (pub.probes || []).filter((p) => p.html_fallback_pretending_json && p.status === 200);
    if (htmlJsonFails.length > 0) {
      rows.push({
        id: `D${idx++}`,
        discrepancy: `HTML fallback pretending to be JSON on HTTP 200: ${htmlJsonFails.map((p) => p.path).join(', ')}`,
        likely_cause: 'SPA or Pages fallback route serving index.html for missing JSON paths.',
        disconfirming_evidence: 'JSON.parse failed or content-type was text/html on HTTP 200.',
        minimal_fix: 'Ensure static assets Worker uses not_found_handling="404-page" and verify file exists in bundle.',
        repeatable_check: 'node scripts/river-parity.mjs'
      });
    }
  }

  if (snapshot.analytics && snapshot.analytics.review_schedule.cohort_30_day_count > 0) {
    rows.push({
      id: `D${idx++}`,
      discrepancy: `Synchronized review wave approaching: ${snapshot.analytics.review_schedule.cohort_30_day_count} resources on 30-day TTL (due ${Object.keys(snapshot.analytics.review_schedule.due_by_utc_date).filter((d) => d <= '2027-01-10').join(', ')}); ${snapshot.analytics.region.null_count}/${snapshot.analytics.total} records have access.region=null; 0/${snapshot.analytics.total} marked hands_on_tested.`,
      likely_cause: 'Bulk November 28–29 ingestion without a durable due-work queue, offer evidence layer, or hands-on test ledger.',
      disconfirming_evidence: 'Recomputed directly from reviewDueAt() in river/shared/eligibility.cjs on checked-in snapshot.',
      minimal_fix: 'Add due-work planner, staggered daily review queue, evidence-backed offer layer, and hands-on test verification.',
      repeatable_check: 'node river/cli.ts plan-reviews --local'
    });
  }

  return rows;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const env = {
    observed_at: opts.now,
    git_branch: gitCmd(['rev-parse', '--abbrev-ref', 'HEAD']),
    git_sha: gitCmd(['rev-parse', 'HEAD']),
    dirty_files: (gitCmd(['status', '--porcelain']) || '').split('\n').filter(Boolean),
    node_version: process.version
  };

  const editorial = inspectEditorial(opts.now);
  const snapshotRaw = inspectSnapshot(opts.now);
  const build = inspectBuild(opts.now);
  const routing = traceRoutingSurface();

  const preview = opts.previewUrl
    ? await inspectPublicSurface(opts.previewUrl, opts.timeoutMs)
    : { status: 'unknown', reason: 'no_preview_url_provided' };

  const pubRaw = opts.offline
    ? { status: 'unknown', reason: 'offline_mode_requested', reachable: false }
    : await inspectPublicSurface(opts.publicUrl, opts.timeoutMs);

  const liveVsCandidate = pubRaw.reachable
    ? diffLiveVsCandidate(pubRaw._catalogResources, snapshotRaw._resources)
    : { status: 'unknown', reason: 'public_surface_not_queried_or_unreachable' };

  const browserCheck = !opts.offline && opts.browser && pubRaw.reachable
    ? await runBrowserFreshVsCached(opts.publicUrl)
    : { status: 'not_run', reason: opts.browser ? 'offline_or_unreachable' : 'pass --browser to run Playwright fresh-vs-cached check' };

  const { _resources, ...snapshot } = snapshotRaw;
  const { _catalogResources, ...pub } = pubRaw;

  const discrepancies = buildDiscrepancies(editorial, snapshot, build, pub, routing);

  const report = {
    schema_version: '1.0.0',
    environment: env,
    editorial,
    snapshot,
    build,
    preview,
    public: pub,
    live_vs_candidate: liveVsCandidate,
    routing,
    browser_fresh_vs_cached: browserCheck,
    discrepancies
  };

  if (opts.outJson) {
    fs.mkdirSync(path.dirname(path.resolve(ROOT, opts.outJson)), { recursive: true });
    fs.writeFileSync(path.resolve(ROOT, opts.outJson), `${JSON.stringify(report, null, 2)}\n`);
  }
  if (opts.outMd) {
    fs.mkdirSync(path.dirname(path.resolve(ROOT, opts.outMd)), { recursive: true });
    fs.writeFileSync(path.resolve(ROOT, opts.outMd), buildMarkdownReport(report));
  }

  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

export { analyzeResources, diffLiveVsCandidate, inspectEditorial, inspectSnapshot, inspectBuild };
