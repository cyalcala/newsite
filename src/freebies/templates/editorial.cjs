'use strict';

const {
  escapeHtml,
  escapeAttr,
  safeHref,
  formatUnknown,
  formatDateHuman,
  formatDateIso
} = require('../escape.cjs');
const {
  renderRiverPageShell,
  renderEmptyOrQuietBanner,
  renderFreshnessSlots
} = require('./layout.cjs');

const EVENT_TYPE_META = Object.freeze({
  new_to_river: { label: 'New to River', cls: 'river-badge-free' },
  new_restriction: { label: 'New restriction', cls: 'river-badge-warn' },
  limit_reduced: { label: 'Limit reduced', cls: 'river-badge-warn' },
  retired: { label: 'Retired / Paid-only', cls: 'river-badge-warn' },
  fixed: { label: 'Fixed / Updated', cls: 'river-badge-info' },
  region_added: { label: 'Region added', cls: 'river-badge-free' },
  back_in_free: { label: 'Back in free tier', cls: 'river-badge-free' }
});

function renderChangeEventCard(ev) {
  const meta = EVENT_TYPE_META[ev.event_type] || { label: ev.event_type || 'Updated', cls: 'river-badge-info' };
  const diffs = Array.isArray(ev.changes) && ev.changes.length
    ? `<ul class="river-diff-list">${ev.changes
        .map((c) => `<li><strong>${escapeHtml(c.label || c.field)}:</strong> <span class="river-diff-old">${escapeHtml(c.before == null ? 'None' : String(c.before))}</span> → <span class="river-diff-new">${escapeHtml(c.after == null ? 'None' : String(c.after))}</span></li>`)
        .join('')}</ul>`
    : '';
  const srcHref = safeHref(ev.source_url);
  return `<li class="river-radar-item river-change-event" data-changed-at="${escapeAttr(ev.changed_at || ev.published_on_river_at || '')}" data-event-type="${escapeAttr(ev.event_type || '')}">
    <div class="river-radar-meta">
      <span class="river-badge ${escapeAttr(meta.cls)}">${escapeHtml(meta.label)}</span>
      <span class="river-radar-ver">v${escapeHtml(formatUnknown(ev.catalog_version))}</span>
      <span>Changed: <time datetime="${escapeAttr(formatDateIso(ev.changed_at) || '')}">${escapeHtml(formatDateHuman(ev.changed_at))}</time></span>
      <span>Published on River: <time datetime="${escapeAttr(formatDateIso(ev.published_on_river_at) || '')}">${escapeHtml(formatDateHuman(ev.published_on_river_at))}</time></span>
      <span>Last checked: <time datetime="${escapeAttr(formatDateIso(ev.last_checked_at) || '')}">${escapeHtml(formatDateHuman(ev.last_checked_at))}</time></span>
    </div>
    <h3><a href="/freebies/r/${encodeURIComponent(ev.slug)}/">${escapeHtml(ev.title)}</a></h3>
    <p><strong>Task impact:</strong> ${escapeHtml(ev.task_impact)}</p>
    ${diffs}
    <p class="river-muted-text"><strong>Next action:</strong> ${escapeHtml(ev.next_action)} · <strong>Method:</strong> ${escapeHtml(ev.verification_method || 'source_check')}${srcHref !== '#' ? ` · <a href="${escapeAttr(srcHref)}" target="_blank" rel="noopener noreferrer">Source evidence ↗</a>` : ''}</p>
  </li>`;
}

function renderLatestPage(data) {
  const changeDoc = data.changeEventsDoc || { last_check_scope: null, events: [] };
  const scope = changeDoc.last_check_scope;
  const curatedEvents = Array.isArray(changeDoc.events) ? changeDoc.events : [];

  const curatedHtml = curatedEvents.length > 0
    ? `<div class="river-change-controls" data-change-window-group data-last-checked="${escapeAttr(scope?.checked_at || '')}">
      <span class="river-change-controls-label">Window (UTC / Asia-Manila):</span>
      <button type="button" class="river-btn river-btn-ghost" data-change-window="24h" aria-pressed="false">Last 24h</button>
      <button type="button" class="river-btn river-btn-ghost" data-change-window="7d" aria-pressed="false">Last 7d</button>
      <button type="button" class="river-btn river-btn-ghost" data-change-window="30d" aria-pressed="true">Last 30d</button>
      <button type="button" class="river-btn river-btn-ghost" data-change-window="all" aria-pressed="false">All recorded</button>
    </div>
    ${scope ? `<p class="river-muted-text">Last completed check: <time datetime="${escapeAttr(formatDateIso(scope.checked_at) || '')}">${escapeHtml(formatDateHuman(scope.checked_at))}</time> · ${escapeHtml(String(scope.sources_checked ?? 0))} sources checked, ${escapeHtml(String(scope.records_reverified ?? 0))} records re-verified, ${escapeHtml(String(scope.records_added ?? 0))} added, ${escapeHtml(String(scope.candidates_rejected ?? 0))} rejected. ${escapeHtml(scope.note || '')}</p>` : ''}
    <ol class="river-radar-list" data-change-feed-list>
      ${curatedEvents.map(renderChangeEventCard).join('')}
    </ol>
    <p class="river-quiet-box" data-change-empty-msg hidden>No confirmed substantive changes in this time window. Routine unchanged re-checks are tracked separately so quiet periods stay honest.</p>`
    : '';

  const items = data.changes.filter(
    (item) => item.default_visible || item.action === 'withdrawn' || item.action === 'expired'
  );
  const listHtml = items.length > 0
    ? `<ol class="river-radar-list">
  ${items
    .slice(0, 60)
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
    <p class="river-kicker">Living River · Release Radar &amp; Change Evidence</p>
    <h1 id="river-latest-heading">Latest Discoveries &amp; Catalog Changes</h1>
    <p class="river-lead">Evidence-backed log of real restrictions, verified additions, URL fixes, and withdrawals with three distinct dates (last checked, changed, published on River) — never fake daily churn.</p>
    <div class="river-hero-actions">
      <a class="river-btn river-btn-primary" href="/freebies/signal/">Check Saved-Tool Impact</a>
      <a class="river-btn river-btn-secondary" href="/freebies/feed.xml">Subscribe via RSS</a>
      <a class="river-btn river-btn-secondary" href="/freebies/recap/">Weekly Recap</a>
    </div>
    ${renderFreshnessSlots(data.snapshot, { returning: true })}
  </div>
</section>

${curatedHtml ? `<section class="river-section" aria-labelledby="river-substantive-changes-heading">
  <div class="river-container">
    <h2 id="river-substantive-changes-heading">Substantive Free-Tier &amp; Catalog Changes</h2>
    ${curatedHtml}
  </div>
</section>` : ''}

<section class="river-section" aria-labelledby="river-pub-history-heading">
  <div class="river-container">
    <h2 id="river-pub-history-heading">Full Snapshot Publication Log</h2>
    ${listHtml}
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: '/freebies/latest/',
    activeNav: 'discover',
    title: 'Latest Discoveries & Release Radar',
    description: 'Chronological release radar of verified additions, restrictions, updates, expirations, and withdrawals in AI Freebies River.',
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
  const active = Array.isArray(data.activeResources) ? data.activeResources : [];
  const unknownCommercial = active.filter((r) => !r.license || r.license.commercial_use === 'unknown').length;
  const unknownRegion = active.filter((r) => !r.access || !r.access.region).length;
  const dossiersCount = Array.isArray(data.dossiersList) ? data.dossiersList.length : 0;
  const offersCount = Array.isArray(data.offersList) ? data.offersList.length : 0;
  const pathsCount = Array.isArray(data.pathsList) ? data.pathsList.length : 0;

  const body = `
<section class="river-page-header" aria-labelledby="river-recap-heading">
  <div class="river-container">
    <p class="river-kicker">Living River · Evidence Summary</p>
    <h1 id="river-recap-heading">Weekly River Recap</h1>
    <p class="river-lead">Snapshot-backed metrics, coverage denominators, and change counts as of <time datetime="${escapeAttr(genIso)}">${escapeHtml(genHuman)}</time>. Unknown counters are reported honestly as Unknown.</p>
    <div class="river-hero-actions">
      <a class="river-btn river-btn-primary" href="/freebies/signal/">Open Freshness Signal</a>
      <a class="river-btn river-btn-secondary" href="/freebies/latest/">View Change Evidence</a>
    </div>
  </div>
</section>

<section class="river-section" aria-labelledby="river-recap-counts-heading">
  <div class="river-container">
    <h2 id="river-recap-counts-heading">Snapshot Telemetry &amp; Honest Coverage Denominators</h2>
    <dl class="river-stat-grid">
      <div class="river-stat-box"><dt>Active eligible</dt><dd>${escapeHtml(formatUnknown(c.active))}</dd></div>
      <div class="river-stat-box"><dt>Pipeline status</dt><dd>${escapeHtml(formatUnknown(snap.pipeline_status))}</dd></div>
      <div class="river-stat-box"><dt>Catalog version</dt><dd>v${escapeHtml(formatUnknown(snap.catalog_version))}</dd></div>
      <div class="river-stat-box"><dt>Decision guides</dt><dd>${escapeHtml(String(dossiersCount))}</dd></div>
      <div class="river-stat-box"><dt>Structured offer profiles</dt><dd>${escapeHtml(String(offersCount))}</dd></div>
      <div class="river-stat-box"><dt>End-to-end paths</dt><dd>${escapeHtml(String(pathsCount))}</dd></div>
      <div class="river-stat-box"><dt>Published in log</dt><dd>${escapeHtml(String(publishedCount))}</dd></div>
      <div class="river-stat-box"><dt>Updated in log</dt><dd>${escapeHtml(String(updatedCount))}</dd></div>
      <div class="river-stat-box"><dt>Withdrawn / Expired</dt><dd>${escapeHtml(String(withdrawnCount))}</dd></div>
      <div class="river-stat-box"><dt>Held (supply fence)</dt><dd>${escapeHtml(formatUnknown(c.held))}</dd></div>
      <div class="river-stat-box"><dt>Unknown commercial terms</dt><dd>${escapeHtml(String(unknownCommercial))} / ${escapeHtml(String(active.length))}</dd></div>
      <div class="river-stat-box"><dt>Unknown region scope</dt><dd>${escapeHtml(String(unknownRegion))} / ${escapeHtml(String(active.length))}</dd></div>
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
    description: 'Evidence-backed weekly summary of AI Freebies River snapshot counts, coverage denominators, additions, updates, and withdrawals.',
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
      <a class="river-btn river-btn-secondary" href="/freebies/signal/#saved-impact">Check restriction impacts</a>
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

function renderAboutPage(data = null) {
  const snap = data && data.snapshot ? data.snapshot : null;
  const active = data && Array.isArray(data.activeResources) ? data.activeResources : [];
  const scope = data && data.changeEventsDoc ? data.changeEventsDoc.last_check_scope : null;
  const unknownCommercial = active.filter((r) => !r.license || r.license.commercial_use === 'unknown').length;
  const unknownRegion = active.filter((r) => !r.access || !r.access.region).length;
  const statusPanel = snap
    ? `<section class="river-section" aria-labelledby="river-status-transparency-heading">
  <div class="river-container">
    <div class="river-detail-panel">
      <h2 id="river-status-transparency-heading">Live Snapshot &amp; Known Coverage Gaps</h2>
      <dl class="river-dl-grid">
        <div><dt>Built snapshot version</dt><dd>v${escapeHtml(String(snap.catalog_version ?? 0))} (${escapeHtml(String(active.length))} active resources, separate from 233 native browser utilities and 14 built-in workflows)</dd></div>
        <div><dt>Last completed check</dt><dd>${scope && scope.checked_at ? `<time datetime="${escapeAttr(formatDateIso(scope.checked_at) || '')}">${escapeHtml(formatDateHuman(scope.checked_at))}</time> (${escapeHtml(String(scope.records_reverified ?? 0))} re-checked, ${escapeHtml(String(scope.records_added ?? 0))} added)` : escapeHtml(formatDateHuman(snap.last_success_at))}</dd></div>
        <div><dt>Known commercial-use gaps</dt><dd>${escapeHtml(String(unknownCommercial))} of ${escapeHtml(String(active.length))} records remain labeled <code>unknown</code> until upstream commercial terms are explicitly verified.</dd></div>
        <div><dt>Known region-scope gaps</dt><dd>${escapeHtml(String(unknownRegion))} of ${escapeHtml(String(active.length))} records remain labeled <code>null / Unknown</code> because audience tags never prove country availability.</dd></div>
      </dl>
    </div>
  </div>
</section>`
    : '';

  const body = `
<section class="river-page-header" aria-labelledby="river-about-heading">
  <div class="river-container">
    <p class="river-kicker">Open Methodology &amp; Trust</p>
    <h1 id="river-about-heading">How AI Freebies River Works</h1>
    <p class="river-lead">A static-first, evidence-backed catalog of free AI resources curated by <a href="/about/">Cyrus Alcala</a>. Every entry separates source evidence, access terms, license scope, and verification depth.</p>
  </div>
</section>

${statusPanel}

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
      <p>Maintainers, educators, and visitors can report a new paywall, broken link, license change, or takedown request at any time:</p>
      <form class="river-correction-form" data-river-correction-form>
        <div class="river-field-row">
          <label for="corr-item">Resource slug or ID</label>
          <input id="corr-item" name="item" type="text" placeholder="e.g. descript or curated:descript">
        </div>
        <div class="river-field-row">
          <label for="corr-reason">Reason</label>
          <select id="corr-reason" name="reason">
            <option value="paywall">Free tier changed or now requires payment / card</option>
            <option value="watermark">Unexpected watermark or export restriction</option>
            <option value="license">Commercial license or SPDX correction</option>
            <option value="broken">Broken link or discontinued product</option>
            <option value="region_device">Region lock or device requirement mismatch</option>
            <option value="takedown">Maintainer takedown / opt-out request</option>
          </select>
        </div>
        <div class="river-field-row">
          <label for="corr-note">What did you observe? (optional URL or quote)</label>
          <textarea id="corr-note" name="note" rows="2" placeholder="Paste pricing page URL or observed limit..."></textarea>
        </div>
        <div class="river-detail-actions">
          <button type="button" class="river-btn river-btn-secondary" data-river-copy-correction>Copy correction report</button>
          <a class="river-btn river-btn-primary" href="/about/#contact">Send via contact form</a>
        </div>
        <p class="river-share-status" data-river-correction-status aria-live="polite"></p>
      </form>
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
        <li><a href="/freebies/data/changes.json"><code>/freebies/data/changes.json</code></a> — Evidence-backed substantive changes with old/new values and sources.</li>
        <li><a href="/freebies/data/version.json"><code>/freebies/data/version.json</code></a> — Poll first with <code>If-None-Match</code> before re-fetching the catalog.</li>
      </ul>
    </div>

    <div class="river-detail-panel">
      <h2>Commercial Reuse &amp; Licensing Boundaries</h2>
      <ul>
        <li><strong>Third-party resources:</strong> Never relicensed by River. Always follow the upstream license and commercial-use status recorded on each resource page.</li>
        <li><strong>River-authored original materials:</strong> Owner-approved open reuse (2026-11-29): <code>CC0-1.0</code> for original prompts, <code>CC-BY-4.0</code> for original guides/checklists, and <code>MIT</code> for original code/workflow templates.</li>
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
    description: 'Open methodology, four verification levels, access classification rules, known coverage gaps, corrections/takedown procedure, and zero-tracking privacy policy.',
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
