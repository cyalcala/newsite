'use strict';

const {
  escapeHtml,
  escapeAttr,
  formatUnknown,
  formatDateHuman,
  formatDateIso
} = require('../escape.cjs');
const {
  renderRiverPageShell,
  renderEmptyOrQuietBanner,
  renderFreshnessSlots
} = require('./layout.cjs');

function renderLatestPage(data) {
  const items = data.changes.filter(
    (item) => item.default_visible || item.action === 'withdrawn' || item.action === 'expired'
  );
  const listHtml = items.length > 0
    ? `<ol class="river-radar-list">
  ${items
    .map((item) => {
      const dateIso = formatDateIso(item.at) || '';
      const dateHuman = formatDateHuman(item.at);
      const badgeLabel = item.action === 'published'
        ? 'New'
        : (item.action === 'updated' ? 'Updated' : (item.action === 'expired' ? 'Expired' : 'Withdrawn'));
      const badgeClass = item.action === 'published'
        ? 'river-badge-free'
        : (item.action === 'updated' ? 'river-badge-info' : 'river-badge-warn');
      return `<li class="river-radar-item">
    <div class="river-radar-meta">
      <span class="river-badge ${escapeAttr(badgeClass)}">${escapeHtml(badgeLabel)}</span>
      <time datetime="${escapeAttr(dateIso)}">${escapeHtml(dateHuman)}</time>
      <span class="river-radar-ver">Snapshot v${escapeHtml(formatUnknown(item.catalog_version))}</span>
    </div>
    <h3><a href="${escapeAttr(item.href)}">${escapeHtml(item.title)}</a></h3>
    <p>${escapeHtml(item.summary)}</p>
  </li>`;
    })
    .join('')}
</ol>`
    : renderEmptyOrQuietBanner(
        'No recent changes recorded yet',
        'Today’s Flow and the Release Radar publish real dated additions, updates, withdrawals, and expirations directly from snapshot.changes.',
        [
          { label: 'Browse Full Catalog', href: '/freebies/catalog/' },
          { label: 'Weekly Recap', href: '/freebies/recap/' }
        ]
      );

  const body = `
<section class="river-page-header" aria-labelledby="river-latest-heading">
  <div class="river-container">
    <p class="river-kicker">Living River · Release Radar</p>
    <h1 id="river-latest-heading">Latest Discoveries &amp; Catalog Changes</h1>
    <p class="river-lead">Chronological log of verified new additions, updates, expirations, and withdrawals — no synthetic timestamps or artificial hype.</p>
    <div class="river-hero-actions">
      <a class="river-btn river-btn-secondary" href="/freebies/feed.xml">Subscribe via RSS</a>
      <a class="river-btn river-btn-secondary" href="/freebies/recap/">Weekly Recap</a>
    </div>
    ${renderFreshnessSlots(data.snapshot, { returning: true })}
  </div>
</section>

<section class="river-section" aria-label="Chronological catalog changes">
  <div class="river-container">
    <h2 class="river-sr-only">Publication history</h2>
    ${listHtml}
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/latest/',
    activeNav: 'discover',
    title: 'Latest Discoveries & Release Radar',
    description: 'Chronological release radar of verified additions, updates, expirations, and withdrawals in AI Freebies River.',
    ogImage: '/freebies/og/home.png',
    body
  });
}

function renderRecapPage(data) {
  const snap = data.snapshot;
  const c = snap.counts || {};
  const publishedCount = data.changes.filter((ch) => ch.action === 'published' && ch.eligible).length;
  const updatedCount = data.changes.filter((ch) => ch.action === 'updated' && ch.eligible).length;
  const withdrawnCount = data.changes.filter((ch) => ch.action === 'withdrawn' || ch.action === 'expired').length;
  const genIso = formatDateIso(snap.generated_at) || '';
  const genHuman = formatDateHuman(snap.generated_at);

  const body = `
<section class="river-page-header" aria-labelledby="river-recap-heading">
  <div class="river-container">
    <p class="river-kicker">Living River · Evidence Summary</p>
    <h1 id="river-recap-heading">Weekly River Recap</h1>
    <p class="river-lead">Snapshot-backed metrics and change counts as of <time datetime="${escapeAttr(genIso)}">${escapeHtml(genHuman)}</time>. Unknown counters are reported honestly as Unknown.</p>
  </div>
</section>

<section class="river-section" aria-labelledby="river-recap-counts-heading">
  <div class="river-container">
    <h2 id="river-recap-counts-heading">Snapshot Telemetry</h2>
    <dl class="river-stat-grid">
      <div class="river-stat-box"><dt>Active eligible</dt><dd>${escapeHtml(formatUnknown(c.active))}</dd></div>
      <div class="river-stat-box"><dt>Pipeline status</dt><dd>${escapeHtml(formatUnknown(snap.pipeline_status))}</dd></div>
      <div class="river-stat-box"><dt>Catalog version</dt><dd>v${escapeHtml(formatUnknown(snap.catalog_version))}</dd></div>
      <div class="river-stat-box"><dt>Published in log</dt><dd>${escapeHtml(String(publishedCount))}</dd></div>
      <div class="river-stat-box"><dt>Updated in log</dt><dd>${escapeHtml(String(updatedCount))}</dd></div>
      <div class="river-stat-box"><dt>Withdrawn / Expired</dt><dd>${escapeHtml(String(withdrawnCount))}</dd></div>
      <div class="river-stat-box"><dt>Held (supply fence)</dt><dd>${escapeHtml(formatUnknown(c.held))}</dd></div>
      <div class="river-stat-box"><dt>Quarantined</dt><dd>${escapeHtml(formatUnknown(c.quarantined))}</dd></div>
    </dl>
    ${data.changes.length === 0
      ? renderEmptyOrQuietBanner(
          'Quiet snapshot window',
          'No published or updated entries appear in this snapshot’s change log yet.',
          [{ label: 'Browse Full Catalog', href: '/freebies/catalog/' }]
        )
      : ''}
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/recap/',
    activeNav: 'discover',
    title: 'Weekly River Recap',
    description: 'Evidence-backed weekly summary of AI Freebies River snapshot counts, additions, updates, and withdrawals.',
    ogImage: '/freebies/og/home.png',
    body
  });
}

function renderSavedPage() {
  const body = `
<section class="river-page-header" aria-labelledby="river-saved-heading">
  <div class="river-container">
    <p class="river-kicker">Local Bookmarks · Private by Default</p>
    <h1 id="river-saved-heading">Saved Resources</h1>
    <p class="river-lead">Bookmarks are stored strictly in your browser’s local storage — no account, no cloud sync, and no tracking.</p>
    <div class="river-detail-actions">
      <button type="button" class="river-btn river-btn-primary" data-river-export-json>Export JSON</button>
      <button type="button" class="river-btn river-btn-secondary" data-river-export-txt>Export plain text</button>
      <button type="button" class="river-btn river-btn-ghost" data-river-clear-saved>Clear all saved</button>
    </div>
    <p id="river-saved-status" class="river-share-status" data-river-saved-status aria-live="polite"></p>
  </div>
</section>

<section class="river-section" aria-label="Saved bookmarks list">
  <div class="river-container">
    <div id="river-saved-list" class="river-saved-list">
      <div class="river-quiet-box">
        <h2>No saved resources yet (or JavaScript disabled)</h2>
        <p>Click <strong>Save</strong> on any resource card or detail page to store bookmarks locally in this browser. Without JavaScript, you can still browse and bookmark any page using your browser’s built-in bookmarks.</p>
        <div class="river-quiet-actions">
          <a class="river-btn river-btn-primary" href="/freebies/catalog/">Browse Full Catalog</a>
        </div>
      </div>
    </div>
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/saved/',
    activeNav: 'saved',
    title: 'Saved Bookmarks',
    description: 'Local-only browser bookmarks for AI Freebies River with JSON and plain-text export.',
    robots: 'noindex, follow',
    jsonLd: null,
    ogImage: '/freebies/og/home.png',
    body
  });
}

function renderAboutPage() {
  const body = `
<section class="river-page-header" aria-labelledby="river-about-heading">
  <div class="river-container">
    <p class="river-kicker">Open Methodology &amp; Trust</p>
    <h1 id="river-about-heading">How AI Freebies River Works</h1>
    <p class="river-lead">A static-first, evidence-backed catalog of free AI resources curated by <a href="/about/">Cyrus Alcala</a>. Every entry separates source evidence, access terms, license scope, and verification depth.</p>
  </div>
</section>

<section class="river-section" aria-labelledby="river-verification-heading">
  <div class="river-container">
    <h2 id="river-verification-heading">Verification Levels (Honest Depth)</h2>
    <p>Automated checks are never presented as hands-on testing. Every record carries one explicit verification level:</p>
    <div class="river-explore-grid">
      <article class="river-doorway">
        <h3>1. Discovered</h3>
        <p>Initial intake observation from an allowlisted source with a valid public HTTPS URL and baseline evidence.</p>
      </article>
      <article class="river-doorway">
        <h3>2. Source verified</h3>
        <p>Canonical URL, free-access terms, and license evidence confirmed against official upstream documentation.</p>
      </article>
      <article class="river-doorway">
        <h3>3. Editorially curated</h3>
        <p>Reviewed for practical usefulness, prerequisites, limitations, device constraints, and journey placement.</p>
      </article>
      <article class="river-doorway">
        <h3>4. Hands-on tested</h3>
        <p>Directly executed or walked through in a documented environment with recorded notes (never assigned automatically).</p>
      </article>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-access-policy-heading">
  <div class="river-container river-detail-two-col">
    <div class="river-detail-panel">
      <h2 id="river-access-policy-heading">Access Honesty &amp; Opt-In Trials</h2>
      <ul>
        <li><strong>Permanent &amp; Open Free:</strong> OSI open-source software, non-expiring hosted free tiers, and genuinely free public communities.</li>
        <li><strong>Disclosed Limits:</strong> Free tiers with daily caps, expiring credits, self-hosted compute costs, or required external accounts are labeled upfront before click.</li>
        <li><strong>Free Trials Excluded by Default:</strong> Time-limited or credit-card trials never appear in default catalog views, Today’s Flow, or RSS; they appear only when you explicitly opt in via the catalog filter.</li>
        <li><strong>Paid-Only Excluded:</strong> Paid-only products are never published.</li>
      </ul>
    </div>

    <div class="river-detail-panel" id="corrections">
      <h2>Corrections &amp; Takedown Procedure</h2>
      <p>Maintainers, educators, and visitors can request a correction, license update, or immediate removal at any time:</p>
      <ol>
        <li>Use the <a href="/about/#contact">portfolio contact form</a> and include the resource URL or slug plus the requested change.</li>
        <li>Verified takedown or opt-out requests are recorded in the suppression ledger so automated refreshes cannot re-activate the listing.</li>
        <li>Withdrawn or expired URLs resolve to an honest unavailable notice (<code>noindex</code>) or a verified alternative.</li>
      </ol>
    </div>
  </div>
</section>

<section class="river-section" id="agents-and-licensing" aria-labelledby="river-agents-heading">
  <div class="river-container river-detail-two-col">
    <div class="river-detail-panel">
      <h2 id="river-agents-heading">AI-Agent &amp; Machine-Readable Discovery</h2>
      <p>AI agents, researchers, and scripts can query River without scraping HTML:</p>
      <ul>
        <li><a href="/freebies/llms.txt"><code>/freebies/llms.txt</code></a> — Plain-text orientation and endpoint map.</li>
        <li><a href="/freebies/data/agent-index.json"><code>/freebies/data/agent-index.json</code></a> — Endpoint inventory, query params, verification states, and MCP evaluation.</li>
        <li><a href="/freebies/data/catalog.json"><code>/freebies/data/catalog.json</code></a> — Full active catalog with stable IDs, access terms, limits, licenses, and rank.</li>
        <li><a href="/freebies/data/version.json"><code>/freebies/data/version.json</code></a> — Poll first with <code>If-None-Match</code> before re-fetching the catalog.</li>
      </ul>
    </div>

    <div class="river-detail-panel">
      <h2>Commercial Reuse &amp; Licensing Boundaries</h2>
      <ul>
        <li><strong>Third-party resources:</strong> Never relicensed by River. Always follow the upstream license and commercial-use status recorded on each resource page.</li>
        <li><strong>River-authored original materials:</strong> Proposed open schedule (pending final owner sign-off): <code>CC0-1.0</code> for original prompts, <code>CC-BY-4.0</code> for original guides/checklists, and <code>MIT</code> for original code/workflow templates.</li>
        <li>Inspect the machine-readable manifest at <a href="/freebies/data/licensing.json"><code>/freebies/data/licensing.json</code></a>.</li>
      </ul>
    </div>
  </div>
</section>

<section class="river-section" id="privacy" aria-labelledby="river-privacy-heading">
  <div class="river-container">
    <div class="river-detail-panel">
      <h2 id="river-privacy-heading">Privacy &amp; Zero-Tracking Pledge</h2>
      <p>AI Freebies River does not require accounts, login walls, tracking pixels, third-party ad scripts, or behavioral profiling. Local bookmarks on <a href="/freebies/saved/">/freebies/saved/</a> and motion preferences remain strictly in your browser’s <code>localStorage</code>. External links point directly to original contributors so traffic and credit go to them.</p>
      <div class="river-detail-actions">
        <a class="river-btn river-btn-primary" href="/freebies/catalog/">Explore Full Catalog</a>
        <a class="river-btn river-btn-secondary" href="/work/ai-freebies-river/">How this was built</a>
      </div>
    </div>
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/about/',
    activeNav: 'about',
    title: 'Methodology, Verification & Privacy',
    description: 'Open methodology, four verification levels, access classification rules, corrections/takedown procedure, and zero-tracking privacy policy.',
    ogImage: '/freebies/og/home.png',
    body
  });
}

module.exports = {
  renderLatestPage,
  renderRecapPage,
  renderSavedPage,
  renderAboutPage
};
