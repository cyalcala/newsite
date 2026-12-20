'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadFreebiesData } = require('./data.cjs');
const { renderRiverPageShell, renderRiverHeader, renderRiverSubfooter } = require('./templates/layout.cjs');
const { renderHomePage } = require('./templates/home.cjs');
const { renderCatalogPage } = require('./templates/catalog.cjs');
const { renderActiveDetailPage, renderUnavailableDetailPage } = require('./templates/detail.cjs');
const { renderJourneyPage, renderStartHerePage } = require('./templates/journeys.cjs');
const {
  renderCollectionsIndexPage,
  renderKitDetailPage,
  renderTrackDetailPage,
  renderKitsIndexPage,
  renderTracksIndexPage
} = require('./templates/collections.cjs');
const { buildM2Pages } = require('./templates/m2.cjs');
const {
  renderLatestPage,
  renderRecapPage,
  renderSavedPage,
  renderAboutPage
} = require('./templates/editorial.cjs');
const {
  renderGuidesIndexPage,
  renderPathsPage
} = require('./templates/guides-paths.cjs');

function renderLabPlaceholderPage() {
  return renderRiverPageShell({
    currentPath: '/freebies/lab/',
    activeNav: 'lab',
    title: 'AI Lab',
    description: 'Browser-first AI utilities for prompt building, shot lists, and workflow checks (loading in M5).',
    robots: 'noindex, follow',
    jsonLd: null,
    ogImage: '/freebies/og/home.png',
    body: `<section class="river-page-header" aria-labelledby="river-lab-heading">
  <div class="river-container">
    <p class="river-kicker">AI Lab · Browser-First Utilities</p>
    <h1 id="river-lab-heading">AI Lab</h1>
    <p class="river-lead">Deterministic browser-first tools with zero API keys or tracking. Full interactive tools are integrated with the AI Lab module.</p>
    <div class="river-detail-actions">
      <a class="river-btn river-btn-primary" href="/freebies/catalog/">Browse Full Catalog</a>
      <a class="river-btn river-btn-secondary" href="/freebies/">Return to River Home</a>
    </div>
  </div>
</section>`
  });
}

function buildFreebiesPages(options = {}) {
  const data = options.data || loadFreebiesData(options);
  const pages = [
    renderHomePage(data),
    require('./flow/page.cjs').renderFlow(data),
    ...require('./tools/page.cjs').buildToolPages(),
    ...require('./tools/compass.cjs').buildCompassPages(data),
    require('./pocket/page.cjs').page,
    ...require('./toolkit/pages.cjs').pages,
    require('./library/page.cjs').renderLibrary(data),
    require('./templates/filipino.cjs').renderFilipinoGuidePage(data),
    renderGuidesIndexPage(data),
    renderPathsPage(data),
    renderCatalogPage(data),
    renderStartHerePage(data),
    renderCollectionsIndexPage(data),
    ...buildM2Pages(data),
    renderKitsIndexPage(data),
    renderTracksIndexPage(data),
    renderLatestPage(data),
    renderRecapPage(data),
    renderSavedPage(),
    renderAboutPage(data)
  ];

  for (const journey of data.journeys) {
    pages.push(renderJourneyPage(journey, data));
  }

  for (const resource of data.activeResources) {
    pages.push(renderActiveDetailPage(resource, data));
  }

  for (const item of data.unavailable) {
    pages.push(renderUnavailableDetailPage(item, data));
  }

  for (const kit of data.kits) {
    pages.push(renderKitDetailPage(kit, data));
  }

  for (const track of data.tracks) {
    pages.push(renderTrackDetailPage(track, data));
  }

  const labPagesPath = path.join(__dirname, 'lab', 'pages.cjs');
  const labPages = fs.existsSync(labPagesPath) ? require(labPagesPath) : [];
  if (Array.isArray(labPages) && labPages.length > 0) {
    pages.push(...labPages.map((page) => ({
      ...page,
      headerHtml: renderRiverHeader(page.path, 'lab'),
      footerHtml: renderRiverSubfooter()
    })));
  } else {
    pages.push(renderLabPlaceholderPage());
  }

  return pages;
}

const defaultPages = buildFreebiesPages();
defaultPages.buildFreebiesPages = buildFreebiesPages;
module.exports = defaultPages;
