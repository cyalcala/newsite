'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { loadFreebiesData } = require('../../../src/freebies/data.cjs');
const { buildFreebiesPages } = require('../../../src/freebies/pages.cjs');
const { renderHomePage } = require('../../../src/freebies/templates/home.cjs');
const { renderCatalogPage } = require('../../../src/freebies/templates/catalog.cjs');
const { renderActiveDetailPage, renderUnavailableDetailPage } = require('../../../src/freebies/templates/detail.cjs');
const { renderTrackDetailPage, renderCollectionsIndexPage } = require('../../../src/freebies/templates/collections.cjs');
const { renderLatestPage, renderRecapPage, renderSavedPage, renderAboutPage } = require('../../../src/freebies/templates/editorial.cjs');
const { makeSyntheticResource, makeSyntheticSnapshot, makeSyntheticTrack } = require('../../fixtures/synthetic.cjs');

const VALID_SITE_DIR = path.join(__dirname, '..', '..', 'fixtures', 'm4', 'valid-site');
const EDGE_CASES = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', 'm4', 'edge-cases.json'), 'utf8')
);

test('home page renders strictly 5 sections inside body and honest freshness when last_success_at is null', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
  const home = renderHomePage(data);

  const sectionCount = (home.body.match(/<section\b/g) || []).length;
  assert.equal(sectionCount, 5);
  assert.ok(home.footerHtml.includes('<footer class="river-subfooter"'));
  assert.ok(home.body.includes('id="river-motion-toggle"'));
  assert.ok(home.body.includes('data-river-update-slot'));
  assert.ok(home.body.includes('data-river-returning-slot'));

  // Degraded / stale snapshot with last_success_at: null must render Unknown, never generated_at
  const staleData = {
    ...data,
    snapshot: { ...EDGE_CASES.degraded_snapshot_meta },
    activeResources: [],
    defaultVisibleResources: [],
    todaysFlowItems: []
  };
  const staleHome = renderHomePage(staleData);
  assert.ok(staleHome.body.includes('river-status-stale'));
  assert.ok(staleHome.body.includes('Last verified success: Unknown'));
  assert.ok(staleHome.body.includes('Last catalog publish: Unknown'));
  assert.equal(staleHome.body.includes('datetime=""'), false);
});

test('catalog page excludes free_trial from SSR cards, distinguishes skill level options, and escapes JSON islands', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
  const catalog = renderCatalogPage(data);

  assert.ok(catalog.body.includes('<option value="">Any skill level</option>'));
  assert.ok(catalog.body.includes('<option value="all_levels">All levels</option>'));
  assert.equal(catalog.body.includes('data-resource-slug="hosted-video-trial-studio"'), false);
  assert.ok(catalog.body.includes('data-resource-slug="synthetic-video-toolkit"'));
  assert.ok(catalog.body.includes('id="river-catalog-data"'));
  assert.ok(catalog.body.includes('id="river-synonyms-data"'));
  assert.ok(catalog.body.includes('id="river-catalog-empty" class="river-empty-recovery" data-river-empty-state hidden'));
});

test('detail pages enforce 3 levels, Unknown for null fields/empty reasons, Object.hasOwn label safety, and no trial alternative on tombstones', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
  const guide = data.eligibleBySlug.get('filipino-va-starter-guide');
  const detail = renderActiveDetailPage(guide, data);

  assert.ok(detail.body.includes('Access &amp; eligibility upfront'));
  assert.ok(detail.body.includes('Explore: Suitability &amp; Hardware Requirements'));
  assert.ok(detail.body.includes('Deep Dive: Licensing, Provenance &amp; Verification'));
  assert.ok(detail.body.includes('<dt>Upsell / paid tier</dt><dd>Unknown</dd>'));
  assert.ok(detail.body.includes('<dt>Region</dt><dd>Unknown</dd>'));
  assert.ok(detail.body.includes('<dt>SPDX identifier</dt><dd>Unknown</dd>'));

  // Empty rank.reasons and prototype-named resource_type
  const edgeRes = makeSyntheticResource({
    slug: 'edge-res',
    resource_type: 'toString',
    rank: { score: 50, reasons: [] }
  });
  const edgeDetail = renderActiveDetailPage(edgeRes, data);
  assert.ok(edgeDetail.body.includes('<dt>Why ranked</dt><dd>Unknown</dd>'));
  assert.equal(edgeDetail.body.includes('[native code]'), false);

  // Unavailable tombstones
  const withdrawnItem = data.unavailable.find((u) => u.slug === 'retired-clip-tool');
  const withdrawnPage = renderUnavailableDetailPage(withdrawnItem, data);
  assert.equal(withdrawnPage.robots, 'noindex, follow');
  assert.equal(withdrawnPage.jsonLd, null);
  assert.ok(withdrawnPage.body.includes('/freebies/r/synthetic-video-toolkit/'));

  const expiredWithTrialAlt = data.unavailable.find((u) => u.slug === 'expired-ai-webinar');
  const expiredPage = renderUnavailableDetailPage(expiredWithTrialAlt, data);
  assert.equal(expiredPage.body.includes('hosted-video-trial-studio'), false);
});

test('collections, tracks, latest, recap, saved, and about enforce parity, lab deep links, and CSP safety', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
  const pages = buildFreebiesPages({ data });

  const kitPage = pages.find((p) => p.path === '/freebies/kits/synthetic-starter-kit/');
  assert.ok(kitPage);
  assert.ok(kitPage.body.includes('/freebies/r/filipino-va-starter-guide/'));
  assert.ok(kitPage.body.includes('river-ref-unavailable'));
  assert.ok(kitPage.body.includes('data-copy-prompt='));

  const trackPage = pages.find((p) => p.path === '/freebies/tracks/ai-filmmaking/');
  assert.ok(trackPage);
  assert.ok(trackPage.body.includes('href="/freebies/lab/shot-list/"'));
  assert.equal(trackPage.body.includes('href="/freebies/lab/nonexistent-tool/"'), false);

  // Null skill_level on track renders Unknown instead of blank badge
  const nullLevelTrack = makeSyntheticTrack({ skill_level: null });
  const nullTrackPage = renderTrackDetailPage(nullLevelTrack, data);
  assert.ok(nullTrackPage.body.includes('>Unknown</span>'));
  const colPage = renderCollectionsIndexPage({ ...data, tracks: [nullLevelTrack] });
  assert.ok(colPage.body.includes('>Unknown</span>'));

  // /freebies/latest/ must exclude free_trial
  const latest = renderLatestPage(data);
  assert.equal(latest.body.includes('hosted-video-trial-studio'), false);
  assert.ok(latest.body.includes('filipino-va-starter-guide'));
  assert.ok(latest.body.includes('retired-clip-tool'));

  // Missing catalog_version on change never emits vundefined
  const latestMissingVer = renderLatestPage({
    ...data,
    changes: [
      {
        stable_id: 'curated:ph-va-guide',
        action: 'published',
        at: '2026-11-28T01:30:00Z',
        eligible: true,
        default_visible: true,
        title: 'Guide',
        summary: 'Summary',
        href: '/freebies/r/filipino-va-starter-guide/'
      }
    ]
  });
  assert.equal(latestMissingVer.body.includes('vundefined'), false);
  assert.ok(latestMissingVer.body.includes('Snapshot vUnknown'));

  // Recap, Saved, About
  const recap = renderRecapPage(data);
  assert.ok(recap.body.includes('Snapshot Telemetry'));
  const saved = renderSavedPage();
  assert.equal(saved.robots, 'noindex, follow');
  const about = renderAboutPage();
  assert.ok(about.body.includes('id="corrections"'));

  // CSP check across all built M4 pages
  for (const p of pages) {
    if (p.path.startsWith('/freebies/lab/')) continue;
    assert.equal(/\son[a-z]+\s*=/i.test(p.body), false, `${p.path} must not contain inline event handlers`);
    assert.equal(/<script\b(?![^>]*type="application\/json")/i.test(p.body), false, `${p.path} must not contain inline JS`);
  }
});
