'use strict';

const { escapeHtml, escapeAttr, safeHref, formatDateHuman, formatDateIso } = require('../escape.cjs');
const { ACCESS_LABELS, RESOURCE_TYPE_LABELS } = require('../data.cjs');
const { renderRiverPageShell, renderFreshnessSlots } = require('./layout.cjs');
const { renderIcon } = require('./icons.cjs');

const catalog = '/freebies/catalog/';
const HERO_CHIPS = [
  ['Tools', 'tool', '?type=tool'], ['Models', 'cube', '?type=model'],
  ['Prompts', 'wand', '?type=prompt'], ['Tutorials', 'play', '?type=tutorial'],
  ['Repos', 'layers', '?type=repo'], ['Free', 'gift', '?access=free_hosted_no_expiry']
];
const PATHWAYS = [
  ['🚀', 'Start Here', 'Begin your AI journey', '/freebies/start/'],
  ['🎨', 'Imagine', 'AI images, art and design', `${catalog}?q=image`],
  ['🎬', 'Cinema', 'AI filmmaking and storytelling', '/freebies/kits/ai-filmmaking-on-a-budget/'],
  ['⚡', 'Create', 'Prompts, tools and workflows', '/freebies/create/'],
  ['🧩', 'Automate', 'Work smarter with AI', '/freebies/kits/no-code-automation-starter/'],
  ['💻', 'Build', 'Repos, AI agents and dev tools', '/freebies/build/'],
  ['📚', 'Learn', 'Free courses and guides', '/freebies/learn/'],
  ['🧭', 'Explore', 'Browse verified discoveries', catalog]
];
const DISCOVERY_FILTERS = [
  ['All', ''], ['Tools', '?type=tool'], ['Models', '?type=model'],
  ['Repos', '?type=repo'], ['Tutorials', '?type=tutorial'], ['Prompts', '?type=prompt']
];
const DISCOVERY_ART = new Map([
  ['wan-2-1', 'cinema'], ['comfyui', 'studio'], ['browser-use', 'agent'], ['flux-black-forest-labs', 'image']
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
  return `<div class="river-status-banner river-status-${escapeAttr(status)}" role="status">
  <strong>${escapeHtml(status.toUpperCase())}:</strong> ${escapeHtml(messageText)} Last verified success: ${renderDate(snapshot.last_success_at)}.
</div>`;
}

function renderDate(date, compact = false) {
  const iso = formatDateIso(date);
  if (!iso) return 'Unknown';
  const label = formatDateHuman(iso);
  return `<time datetime="${escapeAttr(iso)}">${escapeHtml(compact ? label.replace(/, \d{4}$/, '') : label)}</time>`;
}

function renderDiscovery(resource) {
  const href = `/freebies/r/${encodeURIComponent(resource.slug)}/`;
  const access = ACCESS_LABELS[resource.access.class] || ACCESS_LABELS.unknown;
  const type = RESOURCE_TYPE_LABELS[resource.resource_type] || 'Resource';
  const art = DISCOVERY_ART.get(resource.slug) || 'image';
  return `<li><article class="river-discovery-card" data-resource-slug="${escapeAttr(resource.slug)}">
    <div class="river-discovery-art">
      <img src="/freebies/assets/reference-${art}.webp" alt="" width="416" height="168" loading="lazy" fetchpriority="low" decoding="async">
      <span class="river-discovery-type">${escapeHtml(type)}</span>
    </div>
    <div class="river-discovery-copy">
      <h3><a href="${href}">${escapeHtml(resource.title.replace(/ \(Black Forest Labs\)$/, ''))}</a></h3>
      <button type="button" class="river-discovery-save" aria-label="Save ${escapeAttr(resource.title)}" aria-pressed="false" data-save-id="${escapeAttr(resource.stable_id)}" data-save-slug="${escapeAttr(resource.slug)}" data-save-title="${escapeAttr(resource.title)}">Save</button>
      <p>${escapeHtml(resource.summary)}</p>
      <div class="river-discovery-links">
        <span class="river-discovery-access">${escapeHtml(access)}</span>
        <a class="river-discovery-open" href="${escapeAttr(safeHref(resource.canonical_url))}" target="_blank" rel="noopener noreferrer">Open original <span aria-hidden="true">↗</span></a>
      </div>
    </div>
  </article></li>`;
}

function renderLatestDiscoveries(data) {
  const visibleIds = new Set(data.defaultVisibleResources.map((resource) => resource.stable_id));
  const latestById = new Map();
  for (const item of data.rssItems) {
    const id = item.resource.stable_id;
    if (visibleIds.has(id) && !latestById.has(id)) latestById.set(id, item);
  }
  const entries = [...latestById.values()];
  const latestDate = entries[0]?.at;
  const batch = entries.filter((item) => item.at === latestDate);
  const ordered = [...DISCOVERY_ART.keys()].map((slug) => batch.find((item) => item.resource.slug === slug)).filter(Boolean);
  const latest = [...new Set([...ordered, ...entries])].slice(0, 4);
  return latest.length
    ? `<ul class="river-discovery-grid">${latest.map((item) => renderDiscovery(item.resource)).join('')}</ul>`
    : '<p class="river-discoveries-quiet">Discoveries will appear here after the next verified publication.</p>';
}

const TASK_SHORTCUTS = [
  ['Make subtitles', '/freebies/compass/?q=subtitles+no+watermark'],
  ['Clean audio', '/freebies/paths/#spoken-recording-cleanup-and-transcript'],
  ['Summarize PDF', '/freebies/paths/#public-document-to-checked-summary-outline'],
  ['Free portfolio', '/freebies/paths/#beginner-portfolio-rights-safe-deploy'],
  ['See what changed', '/freebies/latest/']
];

function renderTodaysFlow(items, changeEventsDoc) {
  const scope = changeEventsDoc && changeEventsDoc.last_check_scope;
  const events = Array.isArray(changeEventsDoc && changeEventsDoc.events) ? changeEventsDoc.events : [];
  const topEvents = events.filter((e) => e.channel === 'public_change' && e.event_type !== 'retired').slice(0, 3);

  const windowControls = `<div class="river-window-tabs" role="group" aria-label="Filter recent changes window" data-change-window-group data-last-checked="${escapeAttr(scope?.checked_at || '')}">
    <button type="button" class="river-window-btn" data-change-window="24h" aria-pressed="false">24h</button>
    <button type="button" class="river-window-btn" data-change-window="7d" aria-pressed="false">7d</button>
    <button type="button" class="river-window-btn" data-change-window="30d" aria-pressed="true">30d</button>
  </div>`;

  const scopeLine = scope && scope.checked_at
    ? `<p class="river-reference-checked">Last checked: ${renderDate(scope.checked_at)} · ${escapeHtml(String(scope.records_reverified ?? 0))} re-checked, ${escapeHtml(String(scope.records_added ?? 0))} added</p>`
    : '';

  if (topEvents.length > 0) {
    const typeLabel = (t) => (t === 'new_restriction' ? 'Restriction' : (t === 'new_to_river' ? 'New' : (t === 'fixed' ? 'Updated' : 'Change')));
    const listHtml = `<ul class="river-reference-feed" data-change-feed-list>${topEvents.map((ev) => `<li data-changed-at="${escapeAttr(ev.changed_at || ev.published_on_river_at || '')}">
      <span class="river-reference-feed-icon">${renderIcon(ev.event_type === 'new_restriction' ? 'layers' : 'cube')}</span>
      <div><h3><a href="/freebies/r/${encodeURIComponent(ev.slug)}/">${escapeHtml(ev.title)}</a></h3><p>${escapeHtml(typeLabel(ev.event_type))}: ${escapeHtml(ev.task_impact)}</p></div>
      ${renderDate(ev.changed_at || ev.published_on_river_at, true)}
    </li>`).join('')}</ul>
    <p class="river-reference-quiet" data-change-empty-msg hidden>No confirmed changes in this window.</p>`;
    return `${windowControls}${scopeLine}${listHtml}`;
  }

  if (!items.length) return `${windowControls}${scopeLine}<p class="river-reference-quiet">Quiet window — no confirmed changes since the last completed check. Browse verified tools in the catalog.</p>`;
  return `${windowControls}${scopeLine}<ul class="river-reference-feed" data-change-feed-list>${items.map((item) => `<li data-changed-at="${escapeAttr(item.at || '')}">
    <span class="river-reference-feed-icon">${renderIcon(item.resource.resource_type === 'repo' ? 'layers' : 'cube')}</span>
    <div><h3><a href="${escapeAttr(item.href)}">${escapeHtml(item.title)}</a></h3><p>${escapeHtml(item.summary)}</p></div>
    ${renderDate(item.at, true)}
  </li>`).join('')}</ul>
  <p class="river-reference-quiet" data-change-empty-msg hidden>No confirmed changes in this window.</p>`;
}

function renderFeaturedCollection(data) {
  const kit = data.kitsBySlug.get('ai-filmmaking-on-a-budget') || data.kits[0];
  const href = kit ? `/freebies/kits/${encodeURIComponent(kit.slug)}/` : '/freebies/start/';
  const title = kit ? kit.title : 'First 60 Minutes with Free AI';
  const summary = kit ? kit.summary : 'Get started with a verified resource and a clear next step.';
  return `<a class="river-reference-collection" href="${href}">
    <img src="/freebies/assets/reference-featured.webp" alt="" width="520" height="174" loading="lazy" decoding="async">
    <div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(summary)}</p></div>
    <span class="river-reference-collection-arrow">${renderIcon('arrow')}</span>
  </a>`;
}

function renderHomePage(data) {
  const snap = data.snapshot;
  const chipsHtml = HERO_CHIPS.map(([label, glyph, query]) => `<a href="${escapeAttr(catalog + query)}">${renderIcon(glyph)}${escapeHtml(label)}</a>`).join('');
  const taskShortcutsHtml = TASK_SHORTCUTS.map(([label, href]) => `<a href="${escapeAttr(href)}">${escapeHtml(label)}</a>`).join('');
  const pathwaysHtml = PATHWAYS.map(([glyph, label, summary, href]) => `<li><a class="river-reference-path" href="${escapeAttr(href)}">
    <span class="river-reference-path-icon" aria-hidden="true">${glyph}</span>
    <span class="river-reference-path-name">${escapeHtml(label)}</span>
    <span class="river-reference-path-description">${escapeHtml(summary)}</span>
  </a></li>`).join('');
  const filtersHtml = DISCOVERY_FILTERS.map(([label, query]) => `<a href="${escapeAttr(catalog + query)}">${escapeHtml(label)}</a>`).join('');
  const body = `
<div class="river-reference-scene">
  <div class="river-reference-grid">
    <div class="river-reference-main">
      <section class="river-hero river-reference-hero" aria-labelledby="river-hero-heading">
        <div class="river-reference-art" aria-hidden="true">
          <picture>
            <source type="image/avif" media="(width <= 720px)" srcset="/freebies/assets/reference-river-mobile.avif">
            <source type="image/avif" srcset="/freebies/assets/reference-river.avif">
            <img src="/freebies/assets/reference-river.webp" alt="" width="1280" height="720" fetchpriority="high">
          </picture>
          <img class="river-hero-water" src="/freebies/assets/hero-water-layer.svg" alt="" width="1440" height="810" decoding="async">
        </div>
        <div class="river-reference-intro">
          <p class="river-reference-kicker"><strong>${escapeHtml(String(data.activeResources.length))}</strong> source-checked resources · ${escapeHtml(String((data.dossiersList || []).length))} guides · ${escapeHtml(String((data.pathsList || []).length))} paths</p>
          <h1 id="river-hero-heading">AI Freebies <em>River</em></h1>
          <p class="river-reference-lead">Free tools, open models, and practical guides with checked limits.<br> <a class="river-pocket-link" href="/freebies/compass/">Search by task in Compass →</a> · <a class="river-pocket-link" href="/freebies/toolkit/">Field Kit →</a></p>
          <form class="river-reference-search" role="search" action="${catalog}" method="get">
            <label class="river-sr-only" for="river-hero-search">Search free AI tools, courses, prompts, and guides</label>
            <span class="river-reference-search-icon">${renderIcon('search')}</span>
            <input id="river-hero-search" type="search" name="q" placeholder="Find tools, models, prompts and guides…">
            <button type="submit" aria-label="Search"><span aria-hidden="true">✦</span></button>
          </form>
          <nav class="river-reference-chips" aria-label="Quick catalog filters">${chipsHtml}</nav>
          <nav class="river-task-shortcuts" aria-label="Start by task">${taskShortcutsHtml}</nav>
          ${renderPipelineStatusBanner(snap)}
          ${renderFreshnessSlots(snap, { returning: true })}
        </div>
      </section>
      <section class="river-reference-pathways" aria-labelledby="river-journeys-heading">
        <h2 class="river-sr-only" id="river-journeys-heading">Choose your journey</h2>
        <ul>${pathwaysHtml}</ul>
      </section>
      <section class="river-reference-discoveries" aria-labelledby="river-discovery-heading">
        <div class="river-reference-discovery-head">
          <h2 id="river-discovery-heading"><span aria-hidden="true">🌿</span> Latest Discoveries from the River</h2>
          <nav aria-label="Browse discoveries by type">${filtersHtml}</nav>
        </div>
        ${renderLatestDiscoveries(data)}
        <nav class="river-reference-explore" aria-label="Explore the River">
          <span>Explore the River</span>
          <a href="/freebies/compass/">Compass Search</a><a href="/freebies/guides/">Decision Guides</a><a href="/freebies/paths/">End-to-End Paths</a><a href="/freebies/signal/">Freshness Signal</a><a href="/freebies/library/">Free tools &amp; kits</a><a href="${catalog}">Full Catalog</a><a href="/freebies/collections/">Collections</a>
          <a href="/freebies/latest/">Latest</a><a href="/freebies/lab/">AI Lab</a><a href="/freebies/lab/prompt-builder/pocket-guide/">AI Pocket Guide</a>
          <a href="/freebies/earn/">Earn</a><a href="/freebies/connect/">Connect</a>
        </nav>
      </section>
    </div>
    <aside class="river-reference-rail" aria-label="Recent updates and featured collection">
      <section class="river-reference-panel" aria-labelledby="river-flow-heading">
        <h2 id="river-flow-heading"><span class="river-reference-flow-dot" aria-hidden="true"></span>Today’s Flow</h2>
        <p class="river-reference-published">Last catalog publish: ${renderDate(snap.last_success_at)} (v${escapeHtml(String(snap.catalog_version ?? 0))})</p>
        ${renderTodaysFlow(data.todaysFlowItems, data.changeEventsDoc)}
        <a class="river-reference-all" href="/freebies/latest/">See all updates ${renderIcon('arrow')}</a>
      </section>
      <section class="river-reference-panel river-reference-featured" aria-labelledby="river-featured-heading">
        <h2 id="river-featured-heading"><span aria-hidden="true">⭐</span> Featured Collection</h2>
        ${renderFeaturedCollection(data)}
      </section>
    </aside>
  </div>
</div>
<div class="river-container river-reference-preferences">
  <button type="button" id="river-motion-toggle" class="river-motion-btn" aria-pressed="false">Pause river motion</button>
</div>`;

  return renderRiverPageShell({
    currentPath: '/freebies/',
    activeNav: 'discover',
    title: 'AI Freebies River — Free AI Tools, Courses & Open Workflows',
    titleSuffix: '',
    description: 'Discover verified free AI tools, open-source repositories, courses, communities, and practical workflows with transparent access and hardware facts.',
    ogImage: '/freebies/og/home.png',
    css: ['/freebies/river.css', '/freebies/home.css'],
    headExtra: `<link rel="preload" as="image" type="image/avif" href="/freebies/assets/reference-river-mobile.avif" media="(width <= 720px)" fetchpriority="high">
  <link rel="preload" as="image" type="image/avif" href="/freebies/assets/reference-river.avif" media="(width > 720px)" fetchpriority="high">`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'AI Freebies River',
      url: 'https://cyrusalcala.com/freebies/',
      description: 'Verified free AI tools, open-source repositories, public courses, and practical pathways curated by Cyrus Alcala.',
      creator: { '@type': 'Person', name: 'Cyrus Alcala', url: 'https://cyrusalcala.com' }
    },
    body
  });
}

module.exports = { renderHomePage };
