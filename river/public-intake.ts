import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { safeFetch } from './adapters/ssrf.ts';
import { evaluateSourcePolicy } from './adapters/types.ts';
import { loadReviewHistory, openReviewHistory, planDiscovery } from './discovery/plan.ts';
import type { SourceEntry } from './shared/types.ts';

const indexUrl = 'https://mcstumble.com/tools';
const robotsUrl = 'https://mcstumble.com/robots.txt';
const reviewedRobots = '81c8d7e3b04b52a54bc873b81b51eea51aa58a4538b2fe74cb546563af1dab91';
const week = 7 * 86400000;

export function compareIndex(html: string, known: string[]) {
  const listed = new Set<string>();
  for (const match of html.matchAll(/<a\b[^<>]{0,2048}?\shref=["'](\/tools\/[a-z0-9-]{1,100})["']/gi)) {
    listed.add(new URL(match[1], indexUrl).href);
  }
  if (!html.includes('</html>') || !listed.size || listed.size < known.length * 0.75) {
    throw new Error('Index incomplete or significantly changed. Manual source review required.');
  }
  const previous = new Set(known);
  return {
    listed: listed.size,
    addedForReview: [...listed].filter(url => !previous.has(url)).sort(),
    missingForReview: [...previous].filter(url => !listed.has(url)).sort()
  };
}

async function readPublic(url: string, mime: string, maxBytes: number) {
  const response = await safeFetch(url, {
    allowedHosts: ['mcstumble.com'], allowedEndpoints: [url], maxRedirects: 0, timeoutMs: 10000,
    headers: { 'User-Agent': 'AI-Freebies-River/1.0 (+https://cyrusalcala.com/freebies/about/)' }
  });
  if (response.status !== 200 || !response.headers.get('content-type')?.toLowerCase().startsWith(mime) || !response.body) {
    await response.body?.cancel();
    throw new Error('Public source unavailable or unexpected content type.');
  }
  const chunks = [];
  let bytes = 0;
  const reader = response.body.getReader();
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw new Error('Source response exceeded the review budget.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function reserveRun(db: DatabaseSync, now: number) {
  db.exec('CREATE TABLE IF NOT EXISTS intake (attempt INTEGER PRIMARY KEY, report TEXT)');
  // One atomic reservation covers parallel starts, interrupted fetches and weekly limits.
  const result = db.prepare('INSERT INTO intake(attempt) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM intake WHERE attempt > ?)').run(now, now - week);
  return result.changes === 1;
}

async function run() {
  const registry = JSON.parse(readFileSync('content/freebies/sources.registry.json','utf8'));
  const source: SourceEntry = registry.sources.find((s: SourceEntry) => s.source_id === 'mcstumble');
  const policy = evaluateSourcePolicy(source);
  const spacing = source?.rate_budget?.min_interval_seconds;
  if (!policy.collectionAllowed || !policy.publicationAllowed || source.cadence !== 'weekly' ||
      !source.allowed_hosts.includes('mcstumble.com') || !(source.rate_budget.requests_per_run >= 2) ||
      !(source.rate_budget.requests_per_hour >= 2) || typeof spacing !== 'number' || !Number.isFinite(spacing) || spacing < 0 || spacing > 60) throw new Error('Source policy or request budget requires review.');
  const dir = '.river-local/public-intake';
  mkdirSync(dir,{recursive:true});
  const db = new DatabaseSync(join(dir,'history.sqlite'));
  const now = Date.now();
  try {
    if (!reserveRun(db,now)) {
      console.log('Weekly budget reserved. Latest attempt:', db.prepare('SELECT * FROM intake ORDER BY attempt DESC LIMIT 1').get());
      return;
    }
    const robots = await readPublic(robotsUrl,'text/plain',32768);
    if (createHash('sha256').update(robots).digest('hex') !== reviewedRobots) throw new Error('Robots policy changed. Re-review before collection.');
    await delay(spacing * 1000);
    const html = await readPublic(indexUrl,'text/html',512000);
    const snapshot = JSON.parse(readFileSync('data/freebies/catalog.snapshot.json','utf8'));
    const known = snapshot.resources.filter((r: {source_id:string}) => r.source_id === source.source_id)
      .map((r: {canonical_url:string}) => r.canonical_url);
    const report: Record<string, unknown> = {status:'review', observed_at:new Date(now).toISOString(), source:indexUrl, ...compareIndex(html, known)};
    try {
      const activeCounts = new Map<string, number>();
      for (const resource of snapshot.resources as Array<{source_id:string}>) {
        activeCounts.set(resource.source_id, (activeCounts.get(resource.source_id) ?? 0) + 1);
      }
      const historyDb = openReviewHistory('.river-local/discovery/history.sqlite');
      try {
        report.discovery_plan = planDiscovery(registry.sources, activeCounts, loadReviewHistory(historyDb), {
          now: new Date(now), slots: 5, requestBudget: 40
        });
      } finally {
        historyDb.close();
      }
    } catch (error) {
      report.discovery_plan = {status:'review_required', reason:String(error)};
    }
    db.prepare('UPDATE intake SET report=? WHERE attempt=?').run(JSON.stringify(report),now);
    console.log(JSON.stringify(report,null,2));
  } catch (error) {
    db.prepare('UPDATE intake SET report=? WHERE attempt=?').run(JSON.stringify({status:'review_required',reason:String(error)}),now);
    throw error;
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run();
}
