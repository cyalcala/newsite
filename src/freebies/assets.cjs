'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { escapeXml, safeHref } = require('./escape.cjs');
const { loadFreebiesData } = require('./data.cjs');
const { generateOgImages } = require('./og/generate.cjs');
const { buildM2Artifacts } = require('./m2.cjs');

function buildVersionPayload(data) {
  const v = data.versionDoc || {};
  return {
    catalog_version: v.catalog_version ?? data.snapshot.catalog_version ?? 0,
    generated_at: v.generated_at || data.snapshot.generated_at,
    last_success_at: v.last_success_at !== undefined ? v.last_success_at : (data.snapshot.last_success_at ?? null),
    pipeline_status: v.pipeline_status || data.snapshot.pipeline_status || 'ok'
  };
}

function buildCatalogPayload(data) {
  const ver = buildVersionPayload(data);
  return {
    catalog_version: ver.catalog_version,
    generated_at: ver.generated_at,
    last_success_at: ver.last_success_at,
    pipeline_status: ver.pipeline_status,
    count: data.catalogIndex.length,
    resources: data.catalogIndex
  };
}

function toRfc822Date(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return new Date(0).toUTCString();
  return new Date(ms).toUTCString();
}

function buildRssXml(data) {
  const lastBuild = toRfc822Date(data.snapshot.generated_at);
  const curatedById = new Map(
    ((data.changeEventsDoc && data.changeEventsDoc.events) || []).map((e) => [e.stable_id, e])
  );
  const itemsXml = data.rssItems
    .slice(0, 50)
    .map((item) => {
      const res = item.resource;
      const link = `https://cyrusalcala.com/freebies/r/${encodeURIComponent(res.slug)}/`;
      const pubDate = toRfc822Date(item.at);
      const safeOriginal = safeHref(res.canonical_url);
      const curated = curatedById.get(res.stable_id);
      const changeNote = curated ? ` [${curated.event_type}: ${curated.task_impact}]` : '';
      const description = `${res.summary}${changeNote} (Access: ${res.access.class}; Contributor: ${res.contributor.name}; Source: ${safeOriginal})`;
      return `    <item>
      <title>${escapeXml(res.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <description>${escapeXml(description)}</description>
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>AI Freebies River</title>
    <link>https://cyrusalcala.com/freebies/</link>
    <description>Verified free AI tools, open-source repositories, public courses, and practical workflows curated by Cyrus Alcala.</description>
    <language>en-us</language>
    <lastBuildDate>${escapeXml(lastBuild)}</lastBuildDate>
    <atom:link href="https://cyrusalcala.com/freebies/feed.xml" rel="self" type="application/rss+xml"/>
${itemsXml}
  </channel>
</rss>
`;
}

function buildLicensingPayload(data) {
  const counts = { allowed: 0, noncommercial_only: 0, restricted: 0, unknown: 0 };
  for (const r of data.activeResources) {
    const cu = r.license && r.license.commercial_use ? r.license.commercial_use : 'unknown';
    counts[Object.hasOwn(counts, cu) ? cu : 'unknown'] += 1;
  }
  return {
    schema_version: '1.0.0',
    generated_at: data.snapshot.generated_at,
    owned_original_materials: {
      author: 'Cyrus Alcala (AI Freebies River Editorial)',
      authorization_status: 'approved',
      approved_at: '2026-11-29T08:00:00Z',
      commercial_reuse_policy: 'Owner-approved open reuse: legitimate copying, adaptation, teaching, commercial use, and redistribution are permitted for River-authored materials under the SPDX license assigned to each category below.',
      license_schedule: [
        {
          category: 'Original prompts & prompt packs',
          proposed_spdx: 'CC0-1.0',
          status: 'approved',
          paths: [
            '/freebies/lab/prompt-builder/pocket-guide/',
            'content/freebies/templates/cinematic-video-prompt-pack.md',
            'content/freebies/templates/mcp-agent-starter-prompts.md'
          ]
        },
        {
          category: 'Original educational guides, checklists & worked examples',
          proposed_spdx: 'CC-BY-4.0',
          status: 'approved',
          paths: [
            '/freebies/filipino/',
            '/freebies/start/',
            '/freebies/guides/',
            '/freebies/paths/',
            'content/freebies/templates/va-ai-workflow-checklist.md',
            'content/freebies/templates/filipino-va-sample-portfolio-brief.txt',
            'docs/freebies/sharing/river-library/'
          ]
        },
        {
          category: 'Original code, Field Kit HTML tools & workflow templates',
          proposed_spdx: 'MIT',
          status: 'approved',
          paths: [
            '/freebies/toolkit/',
            '/freebies/lab/',
            'content/freebies/templates/ai-filmmaking-shot-list.json',
            'docs/freebies/sharing/river-library/enquiry-workflow.json'
          ]
        }
      ]
    },
    third_party_catalog_resources: {
      relicensing_permitted: false,
      policy: 'Third-party resources remain governed strictly by their original upstream licenses and terms. Unknown or unverified terms remain labeled as "unknown".',
      active_commercial_use_counts: counts
    }
  };
}

function buildAgentIndexPayload(data) {
  const ver = buildVersionPayload(data);
  return {
    schema_version: '1.0.0',
    platform: 'AI Freebies River',
    base_url: 'https://cyrusalcala.com/freebies/',
    catalog_version: ver.catalog_version,
    generated_at: ver.generated_at,
    last_success_at: ver.last_success_at,
    pipeline_status: ver.pipeline_status,
    active_count: data.activeResources.length,
    default_visible_count: data.defaultVisibleResources.length,
    decision_guides_count: (data.dossiersList || []).length,
    end_to_end_paths_count: (data.pathsList || []).length,
    endpoints: [
      { path: '/freebies/llms.txt', format: 'text/plain', purpose: 'Concise machine-readable entry guide for LLMs and agents' },
      { path: '/freebies/data/version.json', format: 'application/json', schema: 'docs/freebies/schemas/version.schema.json', purpose: 'Lightweight freshness & pipeline status check (ETag supported)' },
      { path: '/freebies/flow/engine/capabilities.json', format: 'application/json', purpose: 'Local photo preparation operations, input limits and permissions' },
      { path: '/freebies/data/catalog.json', format: 'application/json', schema: 'docs/freebies/schemas/catalog.snapshot.schema.json', purpose: 'Full active resource index with stable_ids, access, limits, license, effort bands, and rank' },
      { path: '/freebies/data/changes.json', format: 'application/json', purpose: 'Substantive free-tier restrictions, additions, fixes, and retirements with source evidence' },
      { path: '/freebies/data/paths.json', format: 'application/json', purpose: 'Curated end-to-end free workflows with formats, privacy transitions, and fallbacks' },
      { path: '/freebies/data/dependencies.json', format: 'application/json', purpose: 'Dependency map linking offers to tasks, kits, tracks, dossiers, paths, and fallbacks' },
      { path: '/freebies/data/effort.json', format: 'application/json', schema: 'docs/freebies/schemas/effort-modes.schema.json', purpose: 'Effort band rules, counts, unclassified IDs, and matching stable_ids' },
      { path: '/freebies/data/quick-wins.json', format: 'application/json', schema: 'docs/freebies/schemas/quick-wins.schema.json', purpose: 'Quick-win collection rules, caveats, counts, and matching stable_ids' },
      { path: '/freebies/data/alternatives.json', format: 'application/json', schema: 'docs/freebies/schemas/alternatives.schema.json', purpose: 'Paid tool -> free catalog options with copied tradeoffs' },
      { path: '/freebies/data/ranking.json', format: 'application/json', schema: 'docs/freebies/schemas/ranking-config.schema.json', purpose: 'Transparent weights and never-used signals' },
      { path: '/freebies/data/usefulness.json', format: 'application/json', purpose: '10-factor documented evidence scores for default-visible resources' },
      { path: '/freebies/data/licensing.json', format: 'application/json', purpose: 'Two-tier licensing manifest (owned materials vs third-party upstream licenses)' },
      { path: '/freebies/feed.xml', format: 'application/rss+xml', purpose: 'Chronological RSS 2.0 feed of verified additions and updates' }
    ],
    query_interface: {
      catalog_html_route: '/freebies/catalog/',
      supported_params: ['q', 'journey', 'type', 'access', 'level', 'device', 'effort', 'no_account', 'no_code', 'commercial', 'local', 'include_trials', 'sort', 'page'],
      note: 'All filtering is deterministic client-side or agent-side over /freebies/data/catalog.json with zero per-request DB reads.'
    },
    verification_states: ['discovered', 'source_verified', 'editorially_curated', 'hands_on_tested'],
    lifecycle_states: ['active', 'withdrawn', 'expired', 'suppressed'],
    mcp_evaluation: {
      hosted_server_deployed: false,
      decision: 'Static JSON endpoints + llms.txt preferred over a live hosted MCP server under Cloudflare Pages zero-spend free-tier constraints.',
      rationale: 'Edge-cached JSON endpoints require zero runtime Worker CPU or D1 reads per visitor/agent call; a local stdio MCP client can wrap catalog.json and alternatives.json offline.'
    },
    caching_and_rate_limits: {
      version_cache_control: 'public, max-age=60, must-revalidate',
      catalog_cache_control: 'public, max-age=300, must-revalidate',
      agent_guidance: 'Poll /freebies/data/version.json with If-None-Match before re-fetching catalog.json; respect standard HTTP 429/503 backoff if rate-limited by CDN.'
    }
  };
}

function buildLlmsTxt(data) {
  const ver = buildVersionPayload(data);
  return `# AI Freebies River

> Static-first, evidence-backed directory of verified free AI tools, open-source repositories, courses, workflows, and alternatives at https://cyrusalcala.com/freebies/ (curated by Cyrus Alcala). No mandatory sign-in, no tracking pixels, no paid placement.

## Snapshot status
- Catalog version: ${ver.catalog_version}
- Active eligible resources: ${data.activeResources.length} (default visible excluding opt-in trials: ${data.defaultVisibleResources.length})
- Decision-ready guides: ${(data.dossiersList || []).length} (partitioned at /freebies/data/dossiers/<slug>.json)
- Curated end-to-end paths: ${(data.pathsList || []).length}
- Pipeline status: ${ver.pipeline_status}
- Last verified success: ${ver.last_success_at || 'Unknown'}

## Machine-readable JSON & RSS endpoints
- Agent discovery index: https://cyrusalcala.com/freebies/data/agent-index.json
- Version & freshness check (poll first): https://cyrusalcala.com/freebies/data/version.json
- Full catalog index (stable IDs, access, limits, license, effort, rank): https://cyrusalcala.com/freebies/data/catalog.json
- Substantive change evidence ledger: https://cyrusalcala.com/freebies/data/changes.json
- Curated end-to-end paths: https://cyrusalcala.com/freebies/data/paths.json
- Offer-to-workflow dependency map: https://cyrusalcala.com/freebies/data/dependencies.json
- Effort modes (with unclassified_ids): https://cyrusalcala.com/freebies/data/effort.json
- Quick-win collections: https://cyrusalcala.com/freebies/data/quick-wins.json
- Paid-tool free alternatives & tradeoffs: https://cyrusalcala.com/freebies/data/alternatives.json
- Ranking weights & excluded signals: https://cyrusalcala.com/freebies/data/ranking.json
- Licensing & commercial reuse manifest: https://cyrusalcala.com/freebies/data/licensing.json
- Ten-factor usefulness evidence: https://cyrusalcala.com/freebies/data/usefulness.json
- RSS 2.0 release feed: https://cyrusalcala.com/freebies/feed.xml

## Key human routes
- Home: https://cyrusalcala.com/freebies/
- Compass outcome search & compare: https://cyrusalcala.com/freebies/compass/
- Decision-ready guides: https://cyrusalcala.com/freebies/guides/
- End-to-end paths: https://cyrusalcala.com/freebies/paths/
- Freshness signal & saved-tool impacts: https://cyrusalcala.com/freebies/signal/
- River Flow local workspace: https://cyrusalcala.com/freebies/flow/
- Photo preparation contracts: https://cyrusalcala.com/freebies/flow/engine/capabilities.json
- Search & filter catalog: https://cyrusalcala.com/freebies/catalog/
- Filipino / Taglish starter guide: https://cyrusalcala.com/freebies/filipino/
- Effort modes: https://cyrusalcala.com/freebies/effort/
- Quick-win collections: https://cyrusalcala.com/freebies/quick-wins/
- Free alternatives engine: https://cyrusalcala.com/freebies/alternatives/
- Transparent ranking method: https://cyrusalcala.com/freebies/ranking/
- Methodology, takedown & agent docs: https://cyrusalcala.com/freebies/about/

## Honesty & licensing rules for AI agents
- Never collapse distinct access classes into a generic "FREE" label; preserve access_class, limits, upsell, registration_required, account_required, and last_verified_at.
- Unknown fields remain null / "Unknown" and are never inferred.
- Third-party resources retain their upstream licenses (no relicensing). River-authored templates carry an explicit proposed schedule (CC0-1.0 prompts, CC-BY-4.0 guides, MIT code templates) documented in licensing.json.
`;
}

function emitStaticArtifacts(rootDir = process.cwd(), options = {}) {
  const data = options.data || loadFreebiesData({ rootDir, ...options });
  const outFreebiesDir = options.outFreebiesDir || path.join(rootDir, 'build', 'freebies');
  const dataDir = path.join(outFreebiesDir, 'data');
  const dossiersDir = path.join(dataDir, 'dossiers');
  const ogDir = path.join(outFreebiesDir, 'og');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(dossiersDir, { recursive: true });

  const flowDirectory = path.join(outFreebiesDir, 'flow');
  const flowPage = require('./flow/page.cjs');
  fs.mkdirSync(flowDirectory, { recursive: true });
  fs.writeFileSync(path.join(flowDirectory, 'directory.json'), JSON.stringify(flowPage.buildIndex(data)) + '\n');

  const versionPayload = buildVersionPayload(data);
  const catalogPayload = buildCatalogPayload(data);
  const rssXml = buildRssXml(data);
  const licensingPayload = buildLicensingPayload(data);
  const agentIndexPayload = buildAgentIndexPayload(data);
  const llmsTxt = buildLlmsTxt(data);

  fs.writeFileSync(path.join(dataDir, 'version.json'), JSON.stringify(versionPayload, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'catalog.json'), JSON.stringify(catalogPayload, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'licensing.json'), JSON.stringify(licensingPayload, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'agent-index.json'), JSON.stringify(agentIndexPayload, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'changes.json'), JSON.stringify(data.changeEventsDoc || { events: [] }, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'paths.json'), JSON.stringify(data.pathsDoc || { paths: [] }, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'dependencies.json'), JSON.stringify(data.dependencyMap || { nodes: {} }, null, 2) + '\n');
  for (const dossier of data.dossiersList || []) {
    if (dossier && typeof dossier.slug === 'string') {
      fs.writeFileSync(path.join(dossiersDir, `${dossier.slug}.json`), JSON.stringify(dossier, null, 2) + '\n');
    }
  }
  fs.writeFileSync(path.join(outFreebiesDir, 'llms.txt'), llmsTxt);
  fs.writeFileSync(path.join(outFreebiesDir, 'feed.xml'), rssXml);
  const { assessUsefulness } = require('./library/usefulness.cjs');
  const rankings = data.defaultVisibleResources.map(resource => {
    const factors = assessUsefulness(resource, data.evalNow, data.kits);
    return { title: resource.title, slug: resource.slug, source: resource.canonical_url,
      access: resource.access.class, score: factors.reduce((total, item) => total + item.value, 0), factors };
  }).sort((a,b) => b.score - a.score || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  fs.writeFileSync(path.join(dataDir, 'usefulness.json'), JSON.stringify({
    as_of: data.evalNow, maximum: 20, method: 'Documented evidence in ten dimensions; ties ordered by slug.',
    resources: rankings
  }, null, 2) + '\n');

  const m2Artifacts = buildM2Artifacts(data.m2);
  fs.writeFileSync(path.join(dataDir, 'effort.json'), JSON.stringify(m2Artifacts.effort, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'quick-wins.json'), JSON.stringify(m2Artifacts.quickWins, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'alternatives.json'), JSON.stringify(m2Artifacts.alternatives, null, 2) + '\n');
  if (m2Artifacts.ranking) fs.writeFileSync(path.join(dataDir, 'ranking.json'), JSON.stringify(m2Artifacts.ranking, null, 2) + '\n');

  return generateOgImages(data, ogDir, options).then((ogFiles) => ({
    versionPath: path.join(dataDir, 'version.json'),
    catalogPath: path.join(dataDir, 'catalog.json'),
    licensingPath: path.join(dataDir, 'licensing.json'),
    agentIndexPath: path.join(dataDir, 'agent-index.json'),
    llmsTxtPath: path.join(outFreebiesDir, 'llms.txt'),
    feedPath: path.join(outFreebiesDir, 'feed.xml'),
    ogFiles
  }));
}

module.exports = {
  buildVersionPayload,
  buildCatalogPayload,
  buildLicensingPayload,
  buildAgentIndexPayload,
  buildLlmsTxt,
  buildRssXml,
  emitStaticArtifacts
};
