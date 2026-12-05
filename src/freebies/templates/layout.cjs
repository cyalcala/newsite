'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { renderIcon } = require('./icons.cjs');
const {
  escapeHtml,
  escapeAttr,
  safeHref,
  formatDateHuman,
  formatDateIso
} = require('../escape.cjs');
const {
  ACCESS_LABELS,
  RESOURCE_TYPE_LABELS,
  VERIFICATION_LABELS
} = require('../data.cjs');

const VA_FREELANCE_HUB_URL = 'https://remotejobs-ph.pages.dev/';

const PRIMARY_NAV_ITEMS = Object.freeze([
  { id: 'discover', label: 'Discover', href: '/freebies/' },
  { id: 'learn', label: 'Learn', href: '/freebies/learn/' },
  { id: 'create', label: 'Create', href: '/freebies/create/' },
  { id: 'build', label: 'Build', href: '/freebies/build/' },
  { id: 'earn', label: 'Earn', href: '/freebies/earn/' },
  { id: 'connect', label: 'Connect', href: '/freebies/connect/' }
]);

const UTILITY_NAV_ITEMS = Object.freeze([
  { id: 'collections', label: 'Collections', href: '/freebies/collections/' },
  { id: 'effort', label: 'Effort', href: '/freebies/effort/' },
  { id: 'alternatives', label: 'Alternatives', href: '/freebies/alternatives/' },
  { id: 'lab', label: 'Lab', href: '/freebies/lab/' },
  { id: 'saved', label: 'Saved', href: '/freebies/saved/' },
  { id: 'about', label: 'About', href: '/freebies/about/' }
]);

function getFallbackAssetForResource(resource) {
  const type = resource && resource.resource_type ? resource.resource_type : 'tool';
  const cats = Array.isArray(resource && resource.categories) ? resource.categories : [];
  const tags = Array.isArray(resource && resource.tags) ? resource.tags : [];
  const hasVideoContext = [...cats, ...tags].some((item) =>
    /video|film|cinema|storyboard|motion/i.test(String(item))
  );
  if (hasVideoContext && (type === 'workflow' || type === 'public_creator_resource' || type === 'tool')) {
    return '/freebies/assets/fallback-video.svg';
  }
  switch (type) {
    case 'repo':
    case 'model':
      return '/freebies/assets/fallback-repo.svg';
    case 'public_course':
    case 'free_guide':
    case 'free_certification_opportunity':
    case 'professional_pathway':
    case 'tutorial':
      return '/freebies/assets/fallback-course.svg';
    case 'free_community':
    case 'public_webinar_event':
      return '/freebies/assets/fallback-community.svg';
    case 'prompt':
    case 'template':
      return '/freebies/assets/fallback-prompt.svg';
    default:
      return '/freebies/assets/fallback-tool.svg';
  }
}

function getAccessToneClass(accessClass) {
  if (
    accessClass === 'osi_open_source' ||
    accessClass === 'free_hosted_no_expiry' ||
    accessClass === 'genuinely_free_membership'
  ) {
    return 'river-badge-free';
  }
  if (
    accessClass === 'free_trial' ||
    accessClass === 'free_credits_expiring' ||
    accessClass === 'time_limited_event' ||
    accessClass === 'application_gated_free'
  ) {
    return 'river-badge-limited';
  }
  return 'river-badge-info';
}

function renderRiverHeader(currentPath, activeNav, scene = false) {
  const isHome = currentPath === '/freebies/';
  const resolvedActive = activeNav || currentPath;
  const isCurrent = (item) =>
    resolvedActive === item.id ||
    resolvedActive === item.href ||
    currentPath === item.href;

  const desktopPrimary = PRIMARY_NAV_ITEMS.map((item) => {
    const currentAttr = isCurrent(item) ? ' aria-current="page"' : '';
    return `<a class="river-nav-link" href="${escapeAttr(item.href)}"${currentAttr}>${escapeHtml(item.label)}</a>`;
  }).join('');

  const desktopUtility = UTILITY_NAV_ITEMS.map((item) => {
    const currentAttr = isCurrent(item) ? ' aria-current="page"' : '';
    return `<a class="river-nav-utility-link" href="${escapeAttr(item.href)}"${currentAttr}>${escapeHtml(item.label)}</a>`;
  }).join('');

  const mobileLinks = [...PRIMARY_NAV_ITEMS, ...UTILITY_NAV_ITEMS]
    .map((item) => {
      const currentAttr = isCurrent(item) ? ' aria-current="page"' : '';
      return `<a class="river-mobile-link" href="${escapeAttr(item.href)}"${currentAttr}>${escapeHtml(item.label)}</a>`;
    })
    .join('');

  const homeNavItems = [...PRIMARY_NAV_ITEMS.slice(0, 4), UTILITY_NAV_ITEMS[0]];
  const homeNavIcons = ['compass', 'book', 'wand', 'layers', 'bookmark'];
  const homeLinks = homeNavItems.map((item, index) => `<a class="river-nav-link" href="${escapeAttr(item.href)}"${isCurrent(item) ? ' aria-current="page"' : ''}>${renderIcon(homeNavIcons[index])}${escapeHtml(item.label)}</a>`).join('');
  const flowLink = '<a class="river-mobile-link" href="/freebies/flow/">River Flow</a>';
  const homeTools = `<div class="river-home-tools">
      <a class="river-home-icon-link" href="#river-hero-search" aria-label="Search River">${renderIcon('search')}</a>
      <a class="river-home-icon-link" href="/freebies/latest/" aria-label="Recent catalog updates">${renderIcon('rss')}</a>
      <details class="river-home-more">
        <summary class="river-home-icon-link" aria-label="More River pages">${renderIcon('wave')}</summary>
        <nav class="river-mobile-drawer" aria-label="More River pages">
          ${[...PRIMARY_NAV_ITEMS.slice(4), ...UTILITY_NAV_ITEMS.slice(1)].map((item) => `<a class="river-mobile-link" href="${escapeAttr(item.href)}">${escapeHtml(item.label)}</a>`).join('')}${flowLink}
        </nav>
      </details>
    </div>`;

  return `<header class="river-header${isHome ? ' river-header-home' : scene ? ' river-header-scene' : ''}">
  <div class="river-header-inner">
    <a class="river-brand" href="/freebies/">
      <svg class="river-brand-mark" viewBox="0 0 36 24" width="32" height="22" aria-hidden="true">
        <path d="M2 15 C8 7, 14 21, 20 12 C25 5, 30 14, 34 9" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M4 20 C10 14, 16 23, 22 17 C27 12, 31 18, 34 15" fill="none" stroke="#0d8a94" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
      <span class="river-brand-text">
        <span class="river-brand-title">AI Freebies River</span>
        <span class="river-brand-byline">by Cyrus Alcala</span>
      </span>
    </a>
    ${isHome ? `<nav class="river-nav river-home-nav" aria-label="AI Freebies River navigation">${homeLinks}</nav>` : `<nav class="river-nav" aria-label="AI Freebies River navigation">
      <div class="river-nav-primary">${desktopPrimary}</div>
      <div class="river-nav-utility">${desktopUtility}</div>
    </nav>`}
    <details class="river-mobile-nav">
      <summary class="river-mobile-summary">Menu</summary>
      <nav class="river-mobile-drawer" aria-label="Mobile River navigation">
        ${mobileLinks}${isHome ? flowLink : ''}
      </nav>
    </details>${isHome ? `\n    ${homeTools}` : ''}
  </div>
</header>`;
}

function renderRiverSubfooter() {
  return `<footer class="river-subfooter" aria-label="AI Freebies River information and links">
  <div class="river-container river-subfooter-grid">
    <div class="river-subfooter-brand">
      <p class="river-subfooter-title">AI Freebies River · curated by <a href="/about/">Cyrus Alcala</a></p>
      <p class="river-subfooter-note">Open, static-first directory of free AI learning, creative, builder, and community resources. No accounts, no tracking pixels, no paid placement.</p>
      <div class="river-subfooter-prefs">
        <button type="button" class="river-btn river-btn-ghost" data-river-lite-toggle aria-pressed="false">Data-saver mode: Off</button>
      </div>
    </div>
    <nav class="river-subfooter-links" aria-label="River directory and portfolio links">
      <a href="/freebies/start/">Start Here</a>
      <a href="/freebies/filipino/">Filipino / Taglish Guide</a>
      <a href="/freebies/catalog/">Full Catalog</a>
      <a href="/freebies/collections/">Collections &amp; Tracks</a>
      <a href="/freebies/quick-wins/">Quick Wins</a>
      <a href="/freebies/ranking/">How Ranking Works</a>
      <a href="/freebies/lab/">AI Lab</a>
      <a href="/freebies/saved/">Saved Bookmarks</a>
      <a href="/freebies/about/">Methodology &amp; Takedown</a>
      <a href="/freebies/feed.xml">RSS Feed</a>
      <a href="${escapeAttr(VA_FREELANCE_HUB_URL)}" target="_blank" rel="noopener noreferrer">VA Freelance Hub ↗</a>
      <a href="/work/">Portfolio Work</a>
      <a href="/about/">About Cyrus</a>
    </nav>
  </div>
</footer>`;
}

function renderFreshnessSlots(snapshot, { returning = false } = {}) {
  return `<div class="river-live-slots">
    <div class="river-update-slot" data-river-update-slot data-catalog-version="${escapeAttr(String(snapshot.catalog_version ?? 0))}" aria-live="polite"></div>
    <div class="river-update-slot" data-river-health-slot aria-live="polite"></div>
    ${returning ? '<div class="river-returning-slot" data-river-returning-slot aria-live="polite"></div>' : ''}
  </div>`;
}

function renderRiverPageShell({
  currentPath,
  title,
  titleSuffix,
  description,
  body,
  ogImage = '/freebies/og/home.png',
  robots,
  jsonLd,
  headExtra = '',
  activeNav,
  scene,
  css,
  js
}) {
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const resolvedCss = Array.isArray(css)
    ? css
    : (fs.existsSync(path.join(repoRoot, 'src', 'freebies', 'river.css')) ? ['/freebies/river.css'] : []);
  const resolvedJs = Array.isArray(js)
    ? js
    : (fs.existsSync(path.join(repoRoot, 'src', 'freebies', 'river.js')) ? ['/freebies/river.js'] : []);

  const rssLink = '<link rel="alternate" type="application/rss+xml" title="AI Freebies River RSS" href="/freebies/feed.xml">';
  const combinedHeadExtra = headExtra ? `${rssLink}\n  ${headExtra}` : rssLink;

  return {
    path: currentPath,
    title,
    titleSuffix: titleSuffix !== undefined ? titleSuffix : ' — AI Freebies River',
    description,
    layout: 'river',
    css: resolvedCss,
    js: resolvedJs,
    ogImage,
    robots,
    jsonLd,
    headExtra: combinedHeadExtra,
    headerHtml: renderRiverHeader(currentPath, activeNav, scene),
    footerHtml: renderRiverSubfooter(),
    body
  };
}

function renderAccessSummaryLine(access, accountOnly = false) {
  if (!access || typeof access !== 'object') return '';
  const parts = [];
  if (access.registration_required === true || access.account_required === true) {
    parts.push('External account required');
  } else if (access.registration_required === false && access.account_required === false) {
    parts.push('No account required');
  }
  if (accountOnly) return parts.join(' · ');
  if (access.limits) {
    parts.push(access.limits);
  } else if (access.free_portion) {
    parts.push(access.free_portion);
  }
  return parts.join(' · ');
}

function renderResourceGlanceCard(resource, opts = {}) {
  const detailHref = `/freebies/r/${encodeURIComponent(resource.slug)}/`;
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
  const licenseLabel = resource.license && resource.license.spdx ? resource.license.spdx : 'See license';
  const stars = resource.metrics && resource.metrics.github_stars != null
    ? Number(resource.metrics.github_stars).toLocaleString('en-US')
    : null;
  const verifiedIso = formatDateIso(resource.verification && resource.verification.last_verified_at);
  const verifiedHuman = formatDateHuman(resource.verification && resource.verification.last_verified_at);
  const showLimitsBeforeAction = !opts.direct || accessClass === 'free_trial';
  const accessSummary = renderAccessSummaryLine(resource.access, !showLimitsBeforeAction);
  const accessLimit = !showLimitsBeforeAction && (resource.access?.limits || resource.access?.free_portion);
  const shareUrl = `https://cyrusalcala.com${detailHref}`;
  const reasonNote = opts.reason
    ? `<p class="river-card-reason"><strong>Why this pick:</strong> ${escapeHtml(opts.reason)}</p>`
    : '';

  return `<article class="river-card" data-resource-id="${escapeAttr(resource.stable_id)}" data-resource-slug="${escapeAttr(resource.slug)}">
  <div class="river-card-head">
    <img class="river-card-thumb" src="${escapeAttr(fallbackAsset)}" alt="" width="120" height="96" loading="lazy" decoding="async">
    <div class="river-card-heading">
      <div class="river-card-badges">
        <span class="river-badge ${escapeAttr(accessTone)}">${escapeHtml(accessLabel)}</span>
        <span class="river-badge river-badge-neutral">${escapeHtml(typeLabel)}</span>
        ${opts.direct ? '' : `<span class="river-badge river-badge-neutral">${escapeHtml(licenseLabel)}</span>
        <span class="river-badge river-badge-ver">${escapeHtml(verLabel)}</span>`}
      </div>
      <h3 class="river-card-title"><a href="${escapeAttr(detailHref)}">${escapeHtml(resource.title)}</a></h3>
      <p class="river-card-contrib">By <a href="${escapeAttr(contribHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(resource.contributor.name)}</a></p>
    </div>
  </div>
  ${opts.direct ? '' : `<p class="river-card-summary">${escapeHtml(resource.summary)}</p>`}
  ${reasonNote}
  <div class="river-card-meta">
    ${accessSummary ? `<span class="river-card-terms">${escapeHtml(accessSummary)}</span>` : ''}
    ${stars !== null ? `<span class="river-card-stars">GitHub stars: ${escapeHtml(stars)}</span>` : ''}
    ${!opts.direct && verifiedIso ? `<span class="river-card-verified">Verified <time datetime="${escapeAttr(verifiedIso)}">${escapeHtml(verifiedHuman)}</time></span>` : ''}
  </div>
  <div class="river-card-actions">
    <a class="river-btn river-btn-primary" href="${escapeAttr(originalHref)}" target="_blank" rel="noopener noreferrer">${opts.direct ? 'Open original' : 'Visit original'} <span aria-hidden="true">↗</span></a>
    <a class="river-btn river-btn-secondary" href="${escapeAttr(detailHref)}">Details</a>
    <button type="button" class="river-btn river-btn-ghost" data-save-id="${escapeAttr(resource.stable_id)}" data-save-slug="${escapeAttr(resource.slug)}" data-save-title="${escapeAttr(resource.title)}" aria-pressed="false">Save</button>
    <button type="button" class="river-btn river-btn-ghost" data-share-url="${escapeAttr(shareUrl)}" data-share-title="${escapeAttr(resource.title)}">Share</button>
  </div>${opts.direct ? `
  ${accessLimit ? `<p class="river-card-summary">${escapeHtml(accessLimit)}</p>` : ''}
  <p class="river-card-summary">${escapeHtml(resource.summary)}</p>
  ${verifiedIso ? `<div class="river-card-meta"><span class="river-card-verified">Verified <time datetime="${escapeAttr(verifiedIso)}">${escapeHtml(verifiedHuman)}</time></span></div>` : ''}` : ''}
</article>`;
}

function renderEmptyOrQuietBanner(title, message, links = []) {
  const actions = links
    .map((l) => `<a class="river-btn river-btn-secondary" href="${escapeAttr(safeHref(l.href))}">${escapeHtml(l.label)}</a>`)
    .join('');
  return `<div class="river-quiet-box">
  <h3>${escapeHtml(title)}</h3>
  <p>${escapeHtml(message)}</p>
  ${actions ? `<div class="river-quiet-actions">${actions}</div>` : ''}
</div>`;
}

module.exports = {
  VA_FREELANCE_HUB_URL,
  PRIMARY_NAV_ITEMS,
  UTILITY_NAV_ITEMS,
  getFallbackAssetForResource,
  getAccessToneClass,
  renderRiverHeader,
  renderRiverSubfooter,
  renderFreshnessSlots,
  renderRiverPageShell,
  renderResourceGlanceCard,
  renderEmptyOrQuietBanner
};
