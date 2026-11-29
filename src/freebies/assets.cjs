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
  const itemsXml = data.rssItems
    .slice(0, 50)
    .map((item) => {
      const res = item.resource;
      const link = `https://cyrusalcala.com/freebies/r/${encodeURIComponent(res.slug)}/`;
      const pubDate = toRfc822Date(item.at);
      const safeOriginal = safeHref(res.canonical_url);
      const description = `${res.summary} (Access: ${res.access.class}; Contributor: ${res.contributor.name}; Source: ${safeOriginal})`;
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

function emitStaticArtifacts(rootDir = process.cwd(), options = {}) {
  const data = options.data || loadFreebiesData({ rootDir, ...options });
  const outFreebiesDir = options.outFreebiesDir || path.join(rootDir, 'build', 'freebies');
  const dataDir = path.join(outFreebiesDir, 'data');
  const ogDir = path.join(outFreebiesDir, 'og');

  fs.mkdirSync(dataDir, { recursive: true });

  const versionPayload = buildVersionPayload(data);
  const catalogPayload = buildCatalogPayload(data);
  const rssXml = buildRssXml(data);

  fs.writeFileSync(path.join(dataDir, 'version.json'), JSON.stringify(versionPayload, null, 2) + '\n');
  fs.writeFileSync(path.join(dataDir, 'catalog.json'), JSON.stringify(catalogPayload, null, 2) + '\n');
  fs.writeFileSync(path.join(outFreebiesDir, 'feed.xml'), rssXml);
  const { assessUsefulness } = require('./library/usefulness.cjs');
  const rankings = data.defaultVisibleResources.map(resource => {
    const factors = assessUsefulness(resource, data.evalNow, data.kits);
    return { title: resource.title, slug: resource.slug, source: resource.canonical_url,
      access: resource.access.class, score: factors.reduce((total, item) => total + item.value, 0), factors };
  }).sort((a,b) => b.score - a.score || a.slug.localeCompare(b.slug));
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
    feedPath: path.join(outFreebiesDir, 'feed.xml'),
    ogFiles
  }));
}

module.exports = {
  buildVersionPayload,
  buildCatalogPayload,
  buildRssXml,
  emitStaticArtifacts
};
