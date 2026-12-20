'use strict';

const {
  escapeHtml,
  escapeAttr,
  safeHref,
  formatUnknown,
  formatBoolean,
  formatDateHuman,
  formatDateIso
} = require('../escape.cjs');
const {
  ACCESS_LABELS,
  RESOURCE_TYPE_LABELS,
  VERIFICATION_LABELS
} = require('../data.cjs');
const {
  renderRiverPageShell,
  getFallbackAssetForResource,
  getAccessToneClass
} = require('./layout.cjs');
const { isDefaultCatalogVisible } = require('../../../river/shared/eligibility.cjs');
const { actionVerbForResource, renderDossierSection } = require('./guides-paths.cjs');

function renderTimeValue(iso) {
  const isoDate = formatDateIso(iso);
  if (!isoDate) return 'Unknown';
  return `<time datetime="${escapeAttr(isoDate)}">${escapeHtml(formatDateHuman(iso))}</time>`;
}

function renderActiveDetailPage(resource, data) {
  const safeSlug = encodeURIComponent(resource.slug);
  const detailPath = `/freebies/r/${safeSlug}/`;
  const shareUrl = `https://cyrusalcala.com${detailPath}`;
  const originalHref = safeHref(resource.canonical_url);
  const contribHref = safeHref(resource.contributor && resource.contributor.url);
  const fallbackAsset = getFallbackAssetForResource(resource);
  const accessClass = resource.access && resource.access.class ? resource.access.class : 'unknown';
  const accessLabel = Object.hasOwn(ACCESS_LABELS, accessClass) ? ACCESS_LABELS[accessClass] : accessClass;
  const accessTone = getAccessToneClass(accessClass);
  const typeLabel = Object.hasOwn(RESOURCE_TYPE_LABELS, resource.resource_type)
    ? RESOURCE_TYPE_LABELS[resource.resource_type]
    : resource.resource_type;
  const verLevel = resource.verification && resource.verification.level ? resource.verification.level : 'discovered';
  const verLabel = Object.hasOwn(VERIFICATION_LABELS, verLevel) ? VERIFICATION_LABELS[verLevel] : verLevel;

  const acc = resource.access || {};
  const lic = resource.license || {};
  const req = resource.requirements || {};
  const ver = resource.verification || {};
  const metrics = resource.metrics || null;
  const assessment = require('../library/usefulness.cjs').assessUsefulness(resource, data.evalNow, data.kits);
  const points = assessment.reduce((sum, item) => sum + item.value, 0);
  const dossier = data.dossiersBySlug && data.dossiersBySlug.get(resource.slug);
  const actionVerb = actionVerbForResource(resource, dossier);
  const dossierSectionHtml = renderDossierSection(resource, data);

  const relatedKits = (resource.related && Array.isArray(resource.related.kits) ? resource.related.kits : [])
    .map((slug) => {
      const kit = data.kitsBySlug.get(slug);
      return kit
        ? `<li><a href="/freebies/kits/${escapeAttr(kit.slug)}/">${escapeHtml(kit.title)}</a></li>`
        : '';
    })
    .filter(Boolean)
    .join('');

  const relatedTracks = (resource.related && Array.isArray(resource.related.tracks) ? resource.related.tracks : [])
    .map((slug) => {
      const track = data.tracksBySlug.get(slug);
      return track
        ? `<li><a href="/freebies/tracks/${escapeAttr(track.slug)}/">${escapeHtml(track.title)}</a></li>`
        : '';
    })
    .filter(Boolean)
    .join('');

  const useCasesHtml = Array.isArray(resource.use_cases) && resource.use_cases.length > 0
    ? `<ul>${resource.use_cases.map((u) => `<li>${escapeHtml(u)}</li>`).join('')}</ul>`
    : '<p>Unknown</p>';

  const evidenceLinksHtml = Array.isArray(ver.evidence_urls) && ver.evidence_urls.length > 0
    ? `<ul>${ver.evidence_urls
        .map((u) => {
          const safe = safeHref(u);
          return `<li><a href="${escapeAttr(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u)} ↗</a></li>`;
        })
        .join('')}</ul>`
    : '<p>Unknown</p>';

  const metricsHtml = metrics
    ? `<dl class="river-dl-grid">
  <div><dt>GitHub stars</dt><dd>${metrics.github_stars != null ? escapeHtml(Number(metrics.github_stars).toLocaleString('en-US')) : 'Unknown'}</dd></div>
  <div><dt>Forks</dt><dd>${metrics.forks != null ? escapeHtml(Number(metrics.forks).toLocaleString('en-US')) : 'Unknown'}</dd></div>
  <div><dt>Archived</dt><dd>${escapeHtml(formatBoolean(metrics.archived))}</dd></div>
  <div><dt>Last push</dt><dd>${renderTimeValue(metrics.last_push_at)}</dd></div>
  ${metrics.momentum_score != null ? `<div><dt>Momentum score</dt><dd>${escapeHtml(String(metrics.momentum_score))}</dd></div>` : ''}
</dl>`
    : '<p class="river-muted-text">No external repository metrics recorded for this resource type.</p>';

  const eventHtml = resource.event
    ? `<div class="river-detail-panel">
  <h3>Event schedule</h3>
  <dl class="river-dl-grid">
    <div><dt>Starts</dt><dd>${renderTimeValue(resource.event.starts_at)}</dd></div>
    <div><dt>Ends</dt><dd>${renderTimeValue(resource.event.ends_at)}</dd></div>
    <div><dt>Timezone</dt><dd>${escapeHtml(formatUnknown(resource.event.timezone))}</dd></div>
  </dl>
</div>`
    : '';

  const trialBanner = acc.class === 'free_trial'
    ? `<div class="river-status-banner river-status-limited" role="note">
  <strong>Opt-in Trial Notice:</strong> This offering is a time-limited or usage-capped free trial, not a permanent free resource. Review cancellation and billing terms on the original site before enrolling.
</div>`
    : '';

  const ogSlug = data.activeResources.slice(0, 40).some((r) => r.slug === resource.slug)
    ? `/freebies/og/resource-${safeSlug}.png`
    : '/freebies/og/catalog.png';

  const body = `
<article class="river-detail-article">
  <section class="river-detail-glance river-discovery-mast" aria-labelledby="river-detail-heading">
    <div class="river-container">
      <div class="river-breadcrumbs river-detail-crumb">
        <a data-river-back-catalog href="/freebies/catalog/">← Back to catalog</a>
      </div>
      <div class="river-detail-hero-card">
        <div class="river-detail-hero-top">
          <img class="river-detail-thumb" src="${escapeAttr(fallbackAsset)}" alt="" width="120" height="96">
          <div class="river-detail-head-meta">
            <div class="river-card-badges">
              <span class="river-badge ${escapeAttr(accessTone)}">${escapeHtml(accessLabel)}</span>
              <span class="river-badge river-badge-neutral">${escapeHtml(typeLabel)}</span>
              <span class="river-badge river-badge-ver">${escapeHtml(verLabel)}</span>
              <span class="river-badge river-badge-info">${escapeHtml(actionVerb)}</span>
            </div>
            <h1 id="river-detail-heading">${escapeHtml(resource.title)}</h1>
            <p class="river-detail-contrib">Original contributor: <a href="${escapeAttr(contribHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(resource.contributor.name)} ↗</a></p>
          </div>
        </div>

        <p class="river-detail-summary">${escapeHtml(resource.summary)}</p>

        ${trialBanner}

        <div class="river-detail-actions">
          <a class="river-btn river-btn-primary" href="${escapeAttr(originalHref)}" target="_blank" rel="noopener noreferrer">Open original <span aria-hidden="true">↗</span></a>
          ${dossier ? '<a class="river-btn river-btn-secondary" href="#river-dossier-heading">Read guide</a>' : ''}
          <button type="button" class="river-btn river-btn-secondary" data-save-id="${escapeAttr(resource.stable_id)}" data-save-slug="${escapeAttr(resource.slug)}" data-save-title="${escapeAttr(resource.title)}" aria-pressed="false">Save</button>
          <button type="button" class="river-btn river-btn-secondary" data-copy-text="${escapeAttr(originalHref !== '#' ? originalHref : shareUrl)}" data-copy-label="Upstream address copied to clipboard.">Copy upstream address</button>
          <button type="button" class="river-btn river-btn-secondary" data-share-url="${escapeAttr(shareUrl)}" data-share-title="${escapeAttr(resource.title)}">Share</button>
          <a class="river-btn river-btn-ghost" href="/freebies/about/?item=${safeSlug}&amp;reason=paywall#corrections">Report issue</a>
          <span class="river-share-status" data-river-share-status aria-live="polite"></span>
        </div>

        <div class="river-access-disclosure">
          <h2>Access &amp; eligibility upfront</h2>
          <dl class="river-dl-grid">
            <div><dt>Access class</dt><dd>${escapeHtml(accessLabel)}</dd></div>
            <div><dt>Registration required</dt><dd>${escapeHtml(formatBoolean(acc.registration_required))}</dd></div>
            <div><dt>External account required</dt><dd>${escapeHtml(formatBoolean(acc.account_required))}</dd></div>
            <div><dt>Free portion</dt><dd>${escapeHtml(formatUnknown(acc.free_portion))}</dd></div>
            <div><dt>Limits</dt><dd>${escapeHtml(formatUnknown(acc.limits))}</dd></div>
            <div><dt>Cost notes</dt><dd>${escapeHtml(formatUnknown(acc.cost_notes))}</dd></div>
            <div><dt>Upsell / paid tier</dt><dd>${escapeHtml(formatUnknown(acc.upsell))}</dd></div>
            <div><dt>Region</dt><dd>${escapeHtml(formatUnknown(acc.region))}</dd></div>
            <div><dt>Last verified</dt><dd>${renderTimeValue(ver.last_verified_at)}</dd></div>
          </dl>
        </div>


      </div>
    </div>
  </section>

  ${dossierSectionHtml}

  <section class="river-detail-explore" aria-labelledby="river-explore-level-heading">
    <div class="river-container">
      <h2 id="river-explore-level-heading">Explore: Suitability &amp; Hardware Requirements</h2>
      <div class="river-detail-two-col">
        <div class="river-detail-panel">
          <h3>Who &amp; what it fits</h3>
          <dl class="river-dl-grid">
            <div><dt>Skill level</dt><dd>${escapeHtml(formatUnknown(resource.skill_level))}</dd></div>
            <div><dt>Audience</dt><dd>${escapeHtml(Array.isArray(resource.audience) && resource.audience.length ? resource.audience.join(', ') : 'Unknown')}</dd></div>
            <div><dt>Journeys</dt><dd>${escapeHtml(Array.isArray(resource.journeys) && resource.journeys.length ? resource.journeys.join(', ') : 'Unknown')}</dd></div>
            <div><dt>Why ranked</dt><dd>${escapeHtml(resource.rank && Array.isArray(resource.rank.reasons) && resource.rank.reasons.length > 0 ? resource.rank.reasons.join(' · ') : 'Unknown')}</dd></div>
            <div><dt>Ranking method</dt><dd>${resource.rank && typeof resource.rank.score === 'number' ? `Score ${escapeHtml(String(resource.rank.score))}/100. ` : ''}<a href="/freebies/ranking/">How ranking works</a></dd></div>
          </dl>
          <h4>Practical use cases</h4>
          ${useCasesHtml}
          <details><summary>Usefulness evidence · ${points}/20 points documented</summary>
          <p>Each factor earns up to two points for documented evidence. A zero means an advantage has yet to be established. This is an editorial evidence score.</p>
          <dl>${assessment.map(item => `<dt>${escapeHtml(item.label)} · ${item.value}/2</dt><dd>${escapeHtml(item.evidence)}</dd>`).join('')}</dl></details>
        </div>

        <div class="river-detail-panel">
          <h3>Device &amp; setup</h3>
          <dl class="river-dl-grid">
            <div><dt>Supported OS</dt><dd>${escapeHtml(req.os && req.os.length ? req.os.join(', ') : 'Unknown')}</dd></div>
            <div><dt>Hardware</dt><dd>${escapeHtml(formatUnknown(req.hardware))}</dd></div>
            <div><dt>GPU required</dt><dd>${escapeHtml(formatBoolean(req.gpu_required))}</dd></div>
            <div><dt>Phone friendly</dt><dd>${escapeHtml(formatBoolean(req.phone_friendly))}</dd></div>
            <div><dt>Setup friction</dt><dd>${escapeHtml(formatUnknown(req.setup))}</dd></div>
          </dl>
          <h3>Repository &amp; maintenance</h3>
          ${metricsHtml}
        </div>
      </div>
      ${eventHtml}
    </div>
  </section>

  <section class="river-detail-deep" aria-labelledby="river-deep-level-heading">
    <div class="river-container">
      <h2 id="river-deep-level-heading">Deep Dive: Licensing, Provenance &amp; Verification</h2>
      <div class="river-detail-two-col">
        <div class="river-detail-panel">
          <h3>License breakdown</h3>
          <dl class="river-dl-grid">
            <div><dt>SPDX identifier</dt><dd>${escapeHtml(formatUnknown(lic.spdx))}</dd></div>
            <div><dt>Code license</dt><dd>${escapeHtml(formatUnknown(lic.code))}</dd></div>
            <div><dt>Weights license</dt><dd>${escapeHtml(formatUnknown(lic.weights))}</dd></div>
            <div><dt>Content license</dt><dd>${escapeHtml(formatUnknown(lic.content))}</dd></div>
            <div><dt>Commercial use</dt><dd>${escapeHtml(formatUnknown(lic.commercial_use))}</dd></div>
          </dl>
          <p class="river-evidence-link">
            <a href="${escapeAttr(safeHref(acc.evidence_url))}" target="_blank" rel="noopener noreferrer">Access evidence ↗</a>
            <span aria-hidden="true"> · </span>
            <a href="${escapeAttr(safeHref(lic.evidence_url))}" target="_blank" rel="noopener noreferrer">License evidence ↗</a>
          </p>
        </div>

        <div class="river-detail-panel">
          <h3>Timeline &amp; verification record</h3>
          <dl class="river-dl-grid">
            <div><dt>Verification level</dt><dd>${escapeHtml(verLabel)}</dd></div>
            <div><dt>First discovered</dt><dd>${renderTimeValue(resource.first_discovered_at)}</dd></div>
            <div><dt>Upstream updated</dt><dd>${renderTimeValue(resource.upstream_updated_at)}</dd></div>
            <div><dt>First published</dt><dd>${renderTimeValue(resource.first_published_at)}</dd></div>
            <div><dt>Record updated</dt><dd>${renderTimeValue(resource.updated_at)}</dd></div>
            <div><dt>Stable ID</dt><dd><code>${escapeHtml(resource.stable_id)}</code></dd></div>
          </dl>
          <h4>Verification evidence</h4>
          ${evidenceLinksHtml}
        </div>
      </div>

      ${(relatedKits || relatedTracks) ? `<div class="river-detail-panel river-related-panel">
        <h3>Related collections</h3>
        <ul class="river-related-list">
          ${relatedKits}
          ${relatedTracks}
        </ul>
      </div>` : ''}
    </div>
  </section>
</article>`;

  return renderRiverPageShell({
    currentPath: detailPath,
    scene: true,
    activeNav: resource.journeys && resource.journeys[0] ? resource.journeys[0] : 'discover',
    title: resource.title,
    description: resource.summary,
    ogImage: ogSlug,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CreativeWork',
      name: resource.title,
      description: resource.summary,
      url: shareUrl,
      sameAs: resource.canonical_url,
      author: {
        '@type': 'Organization',
        name: resource.contributor.name,
        url: resource.contributor.url
      }
    },
    body
  });
}

function renderUnavailableDetailPage(item, data) {
  const detailPath = `/freebies/r/${encodeURIComponent(item.slug)}/`;
  const reasonLabel = item.reason === 'expired' ? 'Expired' : 'Withdrawn';
  const dateIso = formatDateIso(item.at) || '';
  const dateHuman = formatDateHuman(item.at);
  const candidateAlt = item.alternative_stable_id
    ? data.eligibleById.get(item.alternative_stable_id) || null
    : null;
  const altResource = candidateAlt && isDefaultCatalogVisible(candidateAlt, data.evalNow)
    ? candidateAlt
    : null;

  const altHtml = altResource
    ? `<div class="river-detail-panel">
  <h2>Verified alternative</h2>
  <p>Consider <a href="/freebies/r/${encodeURIComponent(altResource.slug)}/">${escapeHtml(altResource.title)}</a> — ${escapeHtml(altResource.summary)}</p>
</div>`
    : '';

  const body = `
<div class="river-container river-breadcrumbs">
  <a href="/freebies/catalog/">← Back to catalog</a>
</div>

<section class="river-section river-unavailable" aria-labelledby="river-unavail-heading">
  <div class="river-container">
    <div class="river-status-banner river-status-warn">
      <span class="river-badge river-badge-warn">${escapeHtml(reasonLabel)}</span>
      <span>Recorded <time datetime="${escapeAttr(dateIso)}">${escapeHtml(dateHuman)}</time></span>
    </div>
    <h1 id="river-unavail-heading">${escapeHtml(item.title)} is no longer available in the catalog</h1>
    <p class="river-lead">This resource was ${escapeHtml(item.reason)} during catalog verification or source review and has been removed from public listings.</p>
    ${altHtml}
    <div class="river-detail-actions">
      <a class="river-btn river-btn-primary" href="/freebies/catalog/">Browse active catalog</a>
      <a class="river-btn river-btn-secondary" href="/freebies/about/#corrections">Corrections &amp; takedown policy</a>
    </div>
  </div>
</section>`;

  return renderRiverPageShell({
    currentPath: detailPath,
    activeNav: 'discover',
    scene: true,
    title: `${item.title} (${reasonLabel})`,
    description: `${item.title} has been ${item.reason} and is no longer listed in the active AI Freebies River catalog.`,
    robots: 'noindex, follow',
    jsonLd: null,
    ogImage: '/freebies/og/catalog.png',
    body
  });
}

module.exports = {
  renderActiveDetailPage,
  renderUnavailableDetailPage
};
