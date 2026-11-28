'use strict';

const {
  escapeHtml,
  escapeAttr,
  formatDateHuman,
  formatDateIso
} = require('../escape.cjs');
const {
  renderRiverPageShell,
  renderEmptyOrQuietBanner
} = require('./layout.cjs');

const HERO_CHIPS = Object.freeze([
  { label: 'Phone-only', href: '/freebies/catalog/?device=phone' },
  { label: 'No GPU', href: '/freebies/catalog/?device=no-gpu' },
  { label: 'AI Video', href: '/freebies/catalog/?q=video' },
  { label: 'VA & Earn', href: '/freebies/catalog/?journey=earn' },
  { label: 'Open Source', href: '/freebies/catalog/?access=osi_open_source' }
]);

function renderPipelineStatusBanner(snapshot) {
  const status = snapshot.pipeline_status || 'ok';
  if (status === 'ok') return '';
  const messages = {
    stale: 'Freshness notice: automated catalog refresh is temporarily behind schedule. Showing the last verified snapshot.',
    paused: 'Freshness notice: scheduled pipeline updates are paused. All listed resources remain verified from the last-known-good snapshot.',
    degraded: 'Freshness notice: one or more upstream sources are degraded. Showing only verified resources from the last-known-good snapshot.'
  };
  const messageText = Object.hasOwn(messages, status) ? messages[status] : messages.degraded;
  const lastSuccessIso = formatDateIso(snapshot.last_success_at);
  const lastSuccessHtml = lastSuccessIso
    ? `<time datetime="${escapeAttr(lastSuccessIso)}">${escapeHtml(formatDateHuman(snapshot.last_success_at))}</time>`
    : 'Unknown';
  return `<div class="river-status-banner river-status-${escapeAttr(status)}" role="status">
  <strong>${escapeHtml(status.toUpperCase())}:</strong> ${escapeHtml(messageText)} Last verified success: ${lastSuccessHtml}.
</div>`;
}

function renderFeaturedJourney(data) {
  const starterKit =
    data.kitsBySlug.get('filipino-starter-path') ||
    data.kits[0] ||
    null;

  if (starterKit) {
    const stepCount = Array.isArray(starterKit.steps) ? starterKit.steps.length : 0;
    const prereqs = Array.isArray(starterKit.prerequisites) && starterKit.prerequisites.length > 0
      ? starterKit.prerequisites.slice(0, 2).join(' · ')
      : 'Browser access only';
    const originLabel = starterKit.editorial_origin === 'editorial' ? 'Editorial pathway' : 'Automated-assisted pathway';
    return `<article class="river-featured-card">
  <div class="river-featured-meta">
    <span class="river-badge river-badge-free">${escapeHtml(originLabel)}</span>
    <span class="river-badge river-badge-neutral">${escapeHtml(String(stepCount))} guided steps</span>
  </div>
  <h3 class="river-featured-title">${escapeHtml(starterKit.title)}</h3>
  <p class="river-featured-summary">${escapeHtml(starterKit.summary)}</p>
  <dl class="river-featured-facts">
    <div><dt>Outcome</dt><dd>${escapeHtml(starterKit.goal)}</dd></div>
    <div><dt>Prerequisites</dt><dd>${escapeHtml(prereqs)}</dd></div>
  </dl>
  <div class="river-featured-actions">
    <a class="river-btn river-btn-primary" href="/freebies/kits/${escapeAttr(starterKit.slug)}/">Start this pathway</a>
    <a class="river-btn river-btn-secondary" href="/freebies/collections/">Browse all collections</a>
  </div>
</article>`;
  }

  return `<article class="river-featured-card">
  <div class="river-featured-meta">
    <span class="river-badge river-badge-free">Guided starter path</span>
    <span class="river-badge river-badge-neutral">Phone &amp; browser friendly</span>
  </div>
  <h3 class="river-featured-title">First 60 Minutes with Free AI</h3>
  <p class="river-featured-summary">Begin with practical fundamentals, test one zero-install workflow, and pick a destination tailored to your device and goal.</p>
  <dl class="river-featured-facts">
    <div><dt>Outcome</dt><dd>Reach one verified free resource and clear next step without creating unnecessary accounts.</dd></div>
    <div><dt>Prerequisites</dt><dd>Any phone or computer browser; zero paid subscriptions required.</dd></div>
  </dl>
  <div class="river-featured-actions">
    <a class="river-btn river-btn-primary" href="/freebies/start/">Open Start Here</a>
    <a class="river-btn river-btn-secondary" href="/freebies/earn/">Explore VA &amp; Earn path</a>
  </div>
</article>`;
}

function renderHomePage(data) {
  const snap = data.snapshot;
  const activeCount = data.activeResources.length;
  const lastSuccessIso = formatDateIso(snap.last_success_at);
  const lastSuccessHtml = lastSuccessIso
    ? `<time datetime="${escapeAttr(lastSuccessIso)}">${escapeHtml(formatDateHuman(snap.last_success_at))}</time>`
    : 'Unknown';
  const generatedIso = formatDateIso(snap.generated_at);
  const generatedHtml = generatedIso
    ? `<time datetime="${escapeAttr(generatedIso)}">${escapeHtml(formatDateHuman(snap.generated_at))}</time>`
    : 'Unknown';
  const chipsHtml = HERO_CHIPS.map(
    (chip) => `<a class="river-chip" href="${escapeAttr(chip.href)}">${escapeHtml(chip.label)}</a>`
  ).join('');

  const journeysHtml = data.journeys
    .map(
      (j) => `<a class="river-journey-tile" href="${escapeAttr(j.href)}">
  <img class="river-journey-icon" src="${escapeAttr(j.icon)}" alt="" width="120" height="96" loading="lazy" decoding="async">
  <span class="river-journey-name">${escapeHtml(j.title)}</span>
  <span class="river-journey-desc">${escapeHtml(j.subtitle)}</span>
</a>`
    )
    .join('');

  const flowItems = data.todaysFlowItems;
  const flowBody = flowItems.length > 0
    ? `<ul class="river-flow-list">
  ${flowItems
    .map((item) => {
      const dateIso = formatDateIso(item.at) || '';
      const dateHuman = formatDateHuman(item.at);
      const badgeText = item.action === 'updated' ? 'Updated' : 'New';
      return `<li class="river-flow-item">
    <div class="river-flow-row">
      <span class="river-badge ${item.action === 'updated' ? 'river-badge-info' : 'river-badge-free'}">${escapeHtml(badgeText)}</span>
      <time class="river-flow-date" datetime="${escapeAttr(dateIso)}">${escapeHtml(dateHuman)}</time>
    </div>
    <h3 class="river-flow-title"><a href="${escapeAttr(item.href)}">${escapeHtml(item.title)}</a></h3>
    <p class="river-flow-summary">${escapeHtml(item.summary)}</p>
  </li>`;
    })
    .join('')}
</ul>`
    : renderEmptyOrQuietBanner(
        'Quiet river today',
        'No new or updated discoveries have been published in the current snapshot yet. You can still browse verified free resources across all five journeys.',
        [
          { label: 'Browse Full Catalog', href: '/freebies/catalog/' },
          { label: 'Open Start Here', href: '/freebies/start/' }
        ]
      );

  const body = `
<section class="river-hero" aria-labelledby="river-hero-heading">
  <div class="river-hero-art" aria-hidden="true">
    <picture class="river-hero-layer river-hero-sky">
      <source srcset="/freebies/assets/hero-sky-mountains.avif" type="image/avif">
      <img src="/freebies/assets/hero-sky-mountains.webp" alt="" width="1440" height="810" fetchpriority="high" decoding="async">
    </picture>
    <img class="river-hero-layer river-hero-water" src="/freebies/assets/hero-water-layer.svg" alt="" width="1440" height="810" decoding="async">
    <picture class="river-hero-layer river-hero-foreground">
      <source srcset="/freebies/assets/hero-riverbank-foreground.avif" type="image/avif">
      <img src="/freebies/assets/hero-riverbank-foreground.webp" alt="Original Digital Paradise illustration of a sunlit alpine river valley with a young explorer wearing headphones, a resting cat, cherry blossoms, and koi." width="1440" height="810" fetchpriority="high" decoding="async">
    </picture>
  </div>

  <div class="river-container river-hero-content">
    <div class="river-hero-toolbar">
      <button type="button" id="river-motion-toggle" class="river-motion-btn" aria-pressed="false">Pause river motion</button>
    </div>
    <div class="river-hero-reading">
      <h1 id="river-hero-heading" class="river-hero-title">Verified free AI tools, courses, and open workflows.</h1>
      <p class="river-hero-promise">Clear access terms, honest hardware notes, and direct links to original contributors — zero accounts or paywalls.</p>
      <form class="river-hero-search" role="search" action="/freebies/catalog/" method="get">
        <label class="river-sr-only" for="river-hero-search">Search free AI tools, courses, prompts, and guides</label>
        <input id="river-hero-search" class="river-search-input" type="search" name="q" placeholder="Search goals, tools, courses, or e.g. no GPU, VA, AI video...">
        <button class="river-btn river-btn-primary river-search-submit" type="submit">Search</button>
      </form>
      <div class="river-hero-chips" aria-label="Quick filters">${chipsHtml}</div>
      <div class="river-hero-meta-row">
        <a class="river-btn river-btn-primary" href="/freebies/start/">Start Here</a>
        <p class="river-hero-stats">
          <span><strong>${escapeHtml(String(activeCount))}</strong> verified freebies</span>
          <span aria-hidden="true">·</span>
          <span>Last verified: ${lastSuccessHtml}</span>
          <span aria-hidden="true">·</span>
          <span>Snapshot generated ${generatedHtml}</span>
        </p>
      </div>
      ${renderPipelineStatusBanner(snap)}
      <div class="river-live-slots">
        <div class="river-update-slot" data-river-update-slot data-catalog-version="${escapeAttr(String(snap.catalog_version ?? 0))}" data-generated-at="${escapeAttr(String(snap.generated_at || ''))}" aria-live="polite"></div>
        <div class="river-returning-slot" data-river-returning-slot aria-live="polite"></div>
      </div>
    </div>
  </div>
</section>

<section class="river-section river-journeys" aria-labelledby="river-journeys-heading">
  <div class="river-container">
    <div class="river-section-head">
      <h2 id="river-journeys-heading">Choose your journey</h2>
      <p>Five calm starting places organized by what you want to do next.</p>
    </div>
    <div class="river-journey-grid">
      ${journeysHtml}
    </div>
  </div>
</section>

<div class="river-container river-flow-featured-grid">
  <section class="river-section river-flow" aria-labelledby="river-flow-heading">
    <div class="river-section-head river-section-head-inline">
      <div>
        <h2 id="river-flow-heading">Today’s Flow</h2>
        <p>Recent verified additions and updates from the catalog ledger.</p>
      </div>
      <a class="river-text-link" href="/freebies/latest/">View all updates <span aria-hidden="true">→</span></a>
    </div>
    ${flowBody}
  </section>

  <section class="river-section river-featured" aria-labelledby="river-featured-heading">
    <div class="river-section-head">
      <h2 id="river-featured-heading">Featured Journey</h2>
      <p>One guided pathway with clear prerequisites and next actions.</p>
    </div>
    ${renderFeaturedJourney(data)}
  </section>
</div>

<section class="river-section river-explore" aria-labelledby="river-explore-heading">
  <div class="river-container">
    <div class="river-section-head">
      <h2 id="river-explore-heading">Explore the River</h2>
      <p>Jump straight to the full searchable directory, curated collections, or browser-first utilities.</p>
    </div>
    <div class="river-explore-grid">
      <a class="river-doorway" href="/freebies/catalog/">
        <h3>Full Catalog</h3>
        <p>Search by outcome, access class, skill level, and device requirements.</p>
      </a>
      <a class="river-doorway" href="/freebies/collections/">
        <h3>Outcome Kits &amp; Tracks</h3>
        <p>Step-by-step pathways and structured lessons with eligibility checks.</p>
      </a>
      <a class="river-doorway" href="/freebies/latest/">
        <h3>Latest &amp; Weekly Recap</h3>
        <p>Chronological release radar and transparent weekly catalog summary.</p>
      </a>
      <a class="river-doorway" href="/freebies/lab/">
        <h3>AI Lab</h3>
        <p>Zero-API browser tools: prompt builder, shot list, workflow helpers.</p>
      </a>
      <a class="river-doorway" href="/freebies/saved/">
        <h3>Saved Bookmarks</h3>
        <p>Private local-only bookmarks with JSON and plain-text export.</p>
      </a>
      <a class="river-doorway" href="/freebies/about/">
        <h3>Methodology &amp; Trust</h3>
        <p>Verification levels, access honesty, takedown policy, and privacy.</p>
      </a>
    </div>
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/',
    activeNav: 'discover',
    title: 'AI Freebies River — Free AI Tools, Courses & Open Workflows',
    titleSuffix: '',
    description:
      'Discover verified free AI tools, open-source repositories, courses, communities, and practical workflows with transparent access and hardware facts.',
    ogImage: '/freebies/og/home.png',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'AI Freebies River',
      url: 'https://cyrusalcala.com/freebies/',
      description:
        'Verified free AI tools, open-source repositories, public courses, and practical pathways curated by Cyrus Alcala.',
      creator: {
        '@type': 'Person',
        name: 'Cyrus Alcala',
        url: 'https://cyrusalcala.com'
      }
    },
    body
  });
}

module.exports = {
  HERO_CHIPS,
  renderHomePage
};
