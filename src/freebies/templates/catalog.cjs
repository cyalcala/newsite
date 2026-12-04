'use strict';

const {
  escapeHtml,
  escapeAttr,
  safeInlineJson
} = require('../escape.cjs');
const {
  ACCESS_LABELS,
  RESOURCE_TYPE_LABELS
} = require('../data.cjs');
const {
  renderRiverPageShell,
  renderResourceGlanceCard,
  renderFreshnessSlots
} = require('./layout.cjs');

const PAGE_SIZE = 24;

function sortResources(resources, sortBy = 'latest') {
  const list = [...resources];
  switch (sortBy) {
    case 'updated':
      return list.sort((a, b) => Date.parse(b.updated_at || b.first_published_at) - Date.parse(a.updated_at || a.first_published_at));
    case 'trending':
      return list.sort((a, b) => {
        const ma = a.metrics && typeof a.metrics.momentum_score === 'number' ? a.metrics.momentum_score : -1;
        const mb = b.metrics && typeof b.metrics.momentum_score === 'number' ? b.metrics.momentum_score : -1;
        if (mb !== ma) return mb - ma;
        return (b.rank && b.rank.score ? b.rank.score : 0) - (a.rank && a.rank.score ? a.rank.score : 0);
      });
    case 'useful':
      return list.sort((a, b) => (b.rank && b.rank.score ? b.rank.score : 0) - (a.rank && a.rank.score ? a.rank.score : 0));
    case 'latest':
    default:
      return list.sort((a, b) => Date.parse(b.first_published_at || b.updated_at) - Date.parse(a.first_published_at || a.updated_at));
  }
}

function renderCatalogPage(data) {
  const defaultResources = sortResources(data.defaultVisibleResources, 'latest');
  const firstPage = defaultResources.slice(0, PAGE_SIZE);
  const totalDefault = defaultResources.length;
  const totalPages = Math.max(1, Math.ceil(totalDefault / PAGE_SIZE));

  const effortOptions = (data.m2 ? data.m2.modes : [])
    .map((m) => `<option value="${escapeAttr(m.slug)}">${escapeHtml(m.title)} — ${escapeHtml(m.time_label)}</option>`)
    .join('');
  const typeOptions = Object.entries(RESOURCE_TYPE_LABELS)
    .map(([val, label]) => `<option value="${escapeAttr(val)}">${escapeHtml(label)}</option>`)
    .join('');

  const accessOptions = Object.entries(ACCESS_LABELS)
    .map(([val, label]) => `<option value="${escapeAttr(val)}">${escapeHtml(label)}</option>`)
    .join('');

  const journeyOptions = data.journeys
    .map((j) => `<option value="${escapeAttr(j.id)}">${escapeHtml(j.title)}</option>`)
    .join('');

  const cardsHtml = firstPage.map((r) => `<li>${renderResourceGlanceCard(r, { direct: true })}</li>`).join('');

  const emptyHiddenAttr = totalDefault > 0 ? ' hidden' : '';

  const paginationHtml = totalPages > 1
    ? `<nav id="river-catalog-pagination" class="river-pagination" aria-label="Catalog pagination">
  <span class="river-pagination-info">Page 1 of ${escapeHtml(String(totalPages))}</span>
</nav>`
    : '<nav id="river-catalog-pagination" class="river-pagination" aria-label="Catalog pagination" hidden></nav>';

  const body = `
<section class="river-page-header river-discovery-mast" aria-labelledby="river-catalog-heading">
  <div class="river-container">
    <h1 id="river-catalog-heading">Find your next freebie</h1>
    <p class="river-lead">Search by name or task.</p>
  </div>
</section>

<section class="river-section river-catalog-section" aria-label="Catalog search and filters">
  <div class="river-container">
    <form id="river-catalog-form" class="river-filter-panel" role="search" action="/freebies/catalog/" method="get">
      <div class="river-filter-search-row">
        <label class="river-sr-only" for="river-catalog-search">Search catalog</label>
        <input id="river-catalog-search" class="river-search-input" type="search" name="q" placeholder="Try “remove a photo background”">
        <button class="river-btn river-btn-primary" type="submit">Search</button>
      </div>

      <details class="river-filter-disclosure">
        <summary>Filters and sorting<span data-river-filter-count></span></summary>
        <div class="river-filter-options">
          <div class="river-filter-grid">
            <div class="river-filter-field">
              <label for="river-filter-journey">Journey</label>
              <select id="river-filter-journey" name="journey">
                <option value="">All journeys</option>
                ${journeyOptions}
              </select>
            </div>

            <div class="river-filter-field">
              <label for="river-filter-type">Resource type</label>
              <select id="river-filter-type" name="type">
                <option value="">All types</option>
                ${typeOptions}
              </select>
            </div>

            <div class="river-filter-field">
              <label for="river-filter-access">Access class</label>
              <select id="river-filter-access" name="access">
                <option value="">Default free &amp; open</option>
                ${accessOptions}
              </select>
            </div>

            <div class="river-filter-field">
              <label for="river-filter-level">Skill level</label>
              <select id="river-filter-level" name="level">
                <option value="">Any skill level</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
                <option value="all_levels">All levels</option>
              </select>
            </div>

            <div class="river-filter-field">
              <label for="river-filter-device">Device / hardware</label>
              <select id="river-filter-device" name="device">
                <option value="">Any device</option>
                <option value="phone">Phone-friendly</option>
                <option value="no-gpu">No GPU / low-spec PC</option>
              </select>
            </div>

            <div class="river-filter-field">
              <label for="river-filter-effort">Effort</label>
              <select id="river-filter-effort" name="effort">
                <option value="">Any effort</option>
                ${effortOptions}
              </select>
            </div>

            <div class="river-filter-field">
              <label for="river-filter-sort">Sort by</label>
              <select id="river-filter-sort" name="sort">
                <option value="latest">Latest published</option>
                <option value="updated">Recently updated</option>
                <option value="trending">GitHub momentum</option>
                <option value="useful">Curated usefulness</option>
              </select>
            </div>
          </div>

          <div class="river-filter-toolbar">
            <div class="river-filter-checks">
              <label class="river-checkbox-label">
                <input type="checkbox" id="river-filter-no-account" name="no_account" value="1">
                <span>No account</span>
              </label>
              <label class="river-checkbox-label">
                <input type="checkbox" id="river-filter-no-code" name="no_code" value="1">
                <span>No coding</span>
              </label>
              <label class="river-checkbox-label">
                <input type="checkbox" id="river-filter-commercial" name="commercial" value="1">
                <span>Commercial use allowed</span>
              </label>
              <label class="river-checkbox-label">
                <input type="checkbox" id="river-filter-local" name="local" value="1">
                <span>Download / self-host / offline</span>
              </label>
              <label class="river-checkbox-label">
                <input type="checkbox" id="river-filter-trials" name="include_trials" value="1">
                <span>Include opt-in free trials</span>
              </label>
            </div>
            <div class="river-filter-actions">
              <button type="button" class="river-btn river-btn-secondary" data-river-view-toggle aria-pressed="false">Compact list</button>
            </div>
          </div>
          <button type="submit" class="river-btn river-btn-primary" data-river-show-results>Show results</button>
        </div>
      </details>
    </form>

    ${renderFreshnessSlots(data.snapshot)}

    <h2 class="river-sr-only">Catalog results</h2>
    <div class="river-catalog-status-bar">
      <p id="river-catalog-count" tabindex="-1" class="river-results-count" data-river-results-count>Showing ${escapeHtml(String(firstPage.length))} of ${escapeHtml(String(totalDefault))} verified resources</p>
      <button type="button" class="river-btn river-btn-ghost" data-river-reset data-river-catalog-reset hidden>Reset filters</button>
      <div id="river-catalog-live" class="river-sr-only" aria-live="polite"></div>
    </div>
    <p class="river-panel-meta" data-river-index-status role="status" hidden></p>

    <ul id="river-catalog-results" class="river-card-grid" role="list" aria-label="Catalog results">
      ${cardsHtml}
    </ul>

    <div id="river-catalog-empty" class="river-empty-recovery" data-river-empty-state${emptyHiddenAttr}>
      <h2>No matching resources found</h2>
      <p>Try broadening your search, resetting active filters, or checking one of the suggested starting paths below.</p>
      <div class="river-empty-suggestions">
        <a class="river-chip" href="/freebies/catalog/?device=phone">Phone-friendly</a>
        <a class="river-chip" href="/freebies/catalog/?device=no-gpu">No GPU required</a>
        <a class="river-chip" href="/freebies/catalog/?access=osi_open_source">Open Source</a>
        <a class="river-chip" href="/freebies/start/">Start Here</a>
      </div>
      <button type="button" class="river-btn river-btn-primary" data-river-reset>Clear all filters</button>
    </div>

    ${paginationHtml}
  </div>
</section>

<script type="application/json" id="river-catalog-data">${safeInlineJson(firstPage.map((resource) => data.catalogIndex.find((entry) => entry.stable_id === resource.stable_id)))}</script>
<script type="application/json" id="river-synonyms-data">${safeInlineJson(data.synonyms)}</script>`;

  const page = renderRiverPageShell({
    currentPath: '/freebies/catalog/',
    activeNav: 'discover',
    scene: true,
    title: 'Full Catalog',
    description:
      'Search and filter verified free AI tools, repositories, courses, prompts, and communities by journey, access class, skill level, and hardware.',
    ogImage: '/freebies/og/catalog.png',
    headExtra: `<link rel="preload" as="fetch" href="/freebies/data/catalog.json" crossorigin="anonymous">
  <link rel="preload" as="image" type="image/avif" href="/freebies/assets/reference-river-mobile.avif" media="(width <= 640px) and (not (prefers-reduced-data: reduce))" fetchpriority="high">
  <link rel="preload" as="image" type="image/avif" href="/freebies/assets/reference-river.avif" media="(width > 640px) and (not (prefers-reduced-data: reduce))" fetchpriority="high">`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'AI Freebies River Catalog',
      url: 'https://cyrusalcala.com/freebies/catalog/'
    },
    body
  });
  return { ...page, includeSiteCss: false, bodyClass: 'river-layout river-catalog-layout' };
}

module.exports = {
  PAGE_SIZE,
  sortResources,
  renderCatalogPage
};
