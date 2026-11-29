'use strict';

const { escapeHtml, escapeAttr } = require('../escape.cjs');
const { describeRule } = require('../rules.cjs');
const { DISPLAY_LIMIT } = require('../m2.cjs');
const { renderRiverPageShell, renderResourceGlanceCard } = require('./layout.cjs');

function header(kicker, id, title, lead) {
  return `<section class="river-page-header" aria-labelledby="${id}">
  <div class="river-container">
    <p class="river-kicker">${escapeHtml(kicker)}</p>
    <h1 id="${id}">${escapeHtml(title)}</h1>
    <p class="river-lead">${escapeHtml(lead)}</p>
  </div>
</section>`;
}

function rankWhy(resource) {
  const rank = resource.rank;
  if (!rank || typeof rank.score !== 'number') return 'Rank evidence: Unknown';
  const reasons = Array.isArray(rank.reasons) && rank.reasons.length ? rank.reasons.join(' · ') : 'Unknown';
  return `Rank ${rank.score}/100 from ${reasons}`;
}

function cardList(resources, why, moreHref = '/freebies/catalog/', moreLabel = 'Browse full catalog') {
  const shown = resources.slice(0, DISPLAY_LIMIT);
  const cards = shown.map((r) => renderResourceGlanceCard(r, { reason: `${why} ${rankWhy(r)}` })).join('\n');
  const more = resources.length > shown.length
    ? `<p class="river-panel-meta">Showing the top ${shown.length} of ${resources.length}, ordered by rank then name. <a href="${escapeAttr(moreHref)}">${escapeHtml(moreLabel)} →</a> or inspect the <a href="/freebies/data/quick-wins.json">machine-readable JSON</a>.</p>`
    : '';
  return `<div class="river-card-grid">${cards}</div>${more}`;
}

function criteriaBlock(rule, caveat) {
  return `<div class="river-m2-criteria">
    <h2>How resources qualify</h2>
    <p><strong>Rule:</strong> ${escapeHtml(describeRule(rule))}.</p>
    <p class="river-panel-meta"><strong>Not over-claimed:</strong> a resource only qualifies when the catalog positively records the fact. Unknown never qualifies. ${escapeHtml(caveat)}</p>
  </div>`;
}

function renderEffortIndexPage(data) {
  const m2 = data.m2;
  const unclassifiedCount = m2.effort.unclassified ? m2.effort.unclassified.length : 0;
  const cards = m2.modes.map((m) => {
    const n = m2.effort.members.get(m.slug).length;
    return `<article class="river-editorial-panel">
    <div class="river-card-badges"><span class="river-badge river-badge-info">${escapeHtml(m.time_label)}</span><span class="river-badge river-badge-neutral">${n} resources</span></div>
    <h2 class="river-m2-h"><a href="/freebies/effort/${escapeAttr(m.slug)}/">${escapeHtml(m.title)}</a></h2>
    <p>${escapeHtml(m.summary)}</p>
    <p class="river-panel-meta">${escapeHtml(m.caveat)}</p>
    <div class="river-card-actions">
      <a class="river-btn river-btn-primary" href="/freebies/effort/${escapeAttr(m.slug)}/">Open ${escapeHtml(m.title)}</a>
      <a class="river-btn river-btn-secondary" href="/freebies/catalog/?effort=${escapeAttr(m.slug)}">Filter catalog</a>
    </div>
  </article>`;
  }).join('');
  const unclassifiedNote = unclassifiedCount > 0
    ? `<div class="river-m2-criteria">
    <h2>Unclassified / depends on setup (${unclassifiedCount} resources)</h2>
    <p class="river-panel-meta">${unclassifiedCount} catalog entries (such as GPU-required desktop tools, mixed-setup apps with unknown GPU need, or community forums) are intentionally left out of the five estimated bands above rather than guessing an effort level. <a href="/freebies/catalog/">Browse the full catalog</a> or see <code>unclassified_ids</code> in <a href="/freebies/data/effort.json">effort.json</a>.</p>
  </div>`
    : '';
  const body = `${header('Effort modes', 'river-effort-heading', 'Pick by the time you have', m2.effortDoc.method_note || 'Choose how much effort you can spend.')}
<section class="river-section"><div class="river-container"><div class="river-editorial-grid">${cards}</div>
<p class="river-panel-meta">Modes can overlap: a resource appears in every band whose rule it satisfies. See also <a href="/freebies/quick-wins/">quick-win collections</a>.</p>
${unclassifiedNote}</div></section>`;
  return renderRiverPageShell({
    currentPath: '/freebies/effort/', activeNav: 'effort',
    title: 'Effort modes — instant to weekend to project',
    titleSuffix: '', description: 'Browse free AI resources by effort: instant, 5-minute, one hour, weekend, or project/agent build. Rules are published and unknowns never qualify.',
    body
  });
}

function renderEffortModePage(mode, data) {
  const list = data.m2.effort.members.get(mode.slug);
  const body = `${header(`Effort mode · ${mode.time_label}`, 'river-effort-mode-heading', mode.title, mode.summary)}
<section class="river-section"><div class="river-container">
  ${criteriaBlock(mode.rule, mode.caveat)}
  <h2>${list.length} matching resources</h2>
  ${list.length ? cardList(list, `Matches the ${mode.title} rule.`, `/freebies/catalog/?effort=${encodeURIComponent(mode.slug)}`, `Browse all ${list.length} in catalog`) : '<p>No catalog resources currently satisfy this rule.</p>'}
  <p><a class="river-text-link" href="/freebies/catalog/?effort=${escapeAttr(mode.slug)}">Filter the full catalog by this mode →</a> · <a class="river-text-link" href="/freebies/effort/">All effort modes</a></p>
</div></section>`;
  return renderRiverPageShell({
    currentPath: `/freebies/effort/${mode.slug}/`, activeNav: 'effort',
    title: `${mode.title} — effort mode`, titleSuffix: '',
    description: `${mode.summary} ${list.length} verified free resources.`.slice(0, 300), body
  });
}

function renderQuickWinsIndexPage(data) {
  const m2 = data.m2;
  const cards = m2.collections.map((c) => {
    const n = m2.collectionMembers.get(c.slug).length;
    return `<article class="river-editorial-panel">
    <div class="river-card-badges"><span class="river-badge river-badge-neutral">${n} resources</span></div>
    <h2 class="river-m2-h"><a href="/freebies/quick-wins/${escapeAttr(c.slug)}/">${escapeHtml(c.title)}</a></h2>
    <p>${escapeHtml(c.summary)}</p>
    <p class="river-panel-meta">${escapeHtml(c.caveat)}</p>
    <div class="river-card-actions"><a class="river-btn river-btn-primary" href="/freebies/quick-wins/${escapeAttr(c.slug)}/">Open collection</a></div>
  </article>`;
  }).join('');
  const body = `${header('Quick wins', 'river-qw-heading', 'Quick-win collections', m2.quickDoc.method_note || 'Collections generated from catalog fields.')}
<section class="river-section"><div class="river-container"><div class="river-editorial-grid">${cards}</div></div></section>`;
  return renderRiverPageShell({
    currentPath: '/freebies/quick-wins/', activeNav: 'quick-wins',
    title: 'Quick-win collections', titleSuffix: '',
    description: 'Generated collections: under 5 minutes, no sign-up, works on a phone, free with no expiry. Only recorded facts qualify.', body
  });
}

function renderQuickWinPage(c, data) {
  const list = data.m2.collectionMembers.get(c.slug);
  const body = `${header('Quick-win collection', 'river-qw-detail-heading', c.title, c.summary)}
<section class="river-section"><div class="river-container">
  ${criteriaBlock(c.rule, c.caveat)}
  <h2>${list.length} matching resources</h2>
  ${list.length ? cardList(list, `Qualifies: ${describeRule(c.rule)}.`, '/freebies/catalog/?sort=useful', 'Browse top-ranked catalog items') : '<p>No catalog resources currently satisfy this rule.</p>'}
  <p><a class="river-text-link" href="/freebies/quick-wins/">All quick-win collections</a></p>
</div></section>`;
  return renderRiverPageShell({
    currentPath: `/freebies/quick-wins/${c.slug}/`, activeNav: 'quick-wins',
    title: `${c.title} — quick-win collection`, titleSuffix: '',
    description: `${c.summary} ${list.length} resources.`.slice(0, 300), body
  });
}

function tradeoffRow(o) {
  const t = o.tradeoffs;
  const r = o.resource;
  return `<tr>
    <th scope="row"><a href="/freebies/r/${escapeAttr(r.slug)}/">${escapeHtml(r.title)}</a></th>
    <td>${escapeHtml(t.access)}</td>
    <td>${escapeHtml(t.limits)}</td>
    <td>${escapeHtml(t.upsell)}</td>
    <td>${escapeHtml(t.signup)}</td>
    <td>${escapeHtml(`${t.setup}; ${t.gpu}; ${t.phone}`)}</td>
    <td>${escapeHtml(`${t.commercial}; ${t.license}`)}</td>
  </tr>`;
}

function tradeoffTable(alt) {
  return `<div class="river-m2-table-wrap" tabindex="0" role="region" aria-label="Free options for ${escapeAttr(alt.paid_tool)}">
  <table class="river-m2-table">
    <caption class="river-sr-only">Free catalog options compared for ${escapeHtml(alt.paid_tool)}</caption>
    <thead><tr><th scope="col">Free option</th><th scope="col">Access</th><th scope="col">Limits</th><th scope="col">Paid upsell</th><th scope="col">Sign-up</th><th scope="col">Setup / hardware</th><th scope="col">Commercial use; licence</th></tr></thead>
    <tbody>${alt.resolvedOptions.map(tradeoffRow).join('')}</tbody>
  </table></div>`;
}

const ALT_DISCLAIMER = 'Listing is not a claim of feature parity or output quality. Access, limits, upsell, device needs and licence are copied from each catalog record at build time. "Unknown" means the catalog has no recorded answer.';

function renderAlternativesIndexPage(data) {
  const alts = data.m2.resolvedAlternatives;
  const entries = alts.map((a) => {
    const terms = [a.paid_tool, a.job, ...(a.aliases || [])].join(' ').toLowerCase();
    return `<article class="river-editorial-panel" data-alt-entry data-alt-terms="${escapeAttr(terms)}">
    <h2 class="river-m2-h"><a href="/freebies/alternatives/${escapeAttr(a.slug)}/">${escapeHtml(a.paid_tool)}</a></h2>
    <p class="river-panel-meta">${escapeHtml(a.job)} · ${a.resolvedOptions.length} free options</p>
    <p>${a.resolvedOptions.map((o) => `<a href="/freebies/r/${escapeAttr(o.resource.slug)}/">${escapeHtml(o.resource.title)}</a>`).join(', ')}</p>
  </article>`;
  }).join('');
  const body = `${header('Free alternatives', 'river-alt-heading', 'Free alternatives to paid tools', 'Look up a paid tool or a job you need done and see free catalog options with their recorded limits.')}
<section class="river-section"><div class="river-container">
  <div class="river-filter-field">
    <label for="river-alt-search">Search a paid tool or task</label>
    <input id="river-alt-search" type="search" autocomplete="off" placeholder="e.g. photoshop, transcription, crm" data-alt-search>
  </div>
  <p class="river-panel-meta" data-alt-status aria-live="polite">${alts.length} paid tools listed.</p>
  <p class="river-panel-meta">${escapeHtml(ALT_DISCLAIMER)}</p>
  <div class="river-editorial-grid">${entries}</div>
  <p class="river-panel-meta" data-alt-empty hidden>No match. Try a broader task such as "video" or "audio", or browse the <a href="/freebies/catalog/">full catalog</a>.</p>
</div></section>`;
  return renderRiverPageShell({
    currentPath: '/freebies/alternatives/', activeNav: 'alternatives',
    title: 'Free alternatives to paid tools', titleSuffix: '',
    description: 'Find free and open-source options for paid creative, AI and productivity tools, with honest recorded limits and licences.', body
  });
}

function renderAlternativePage(alt) {
  const body = `${header(`Free alternatives · ${alt.job}`, 'river-alt-detail-heading', `Free options instead of ${alt.paid_tool}`, ALT_DISCLAIMER)}
<section class="river-section"><div class="river-container">
  ${tradeoffTable(alt)}
  <p class="river-panel-meta">Options are ordered by catalog rank, then name. ${escapeHtml('Check each resource page for evidence links and last-verified dates.')}</p>
  <p><a class="river-text-link" href="/freebies/alternatives/">All paid-tool alternatives</a></p>
</div></section>`;
  return renderRiverPageShell({
    currentPath: `/freebies/alternatives/${alt.slug}/`, activeNav: 'alternatives',
    title: `Free alternatives to ${alt.paid_tool}`, titleSuffix: '',
    description: `${alt.resolvedOptions.length} free options for ${alt.job.toLowerCase()} with recorded limits, upsell and licence.`.slice(0, 300), body
  });
}

function rankingTable(caption, colA, colB, items) {
  const bodyRows = items.map((r) => `<tr><th scope="row">${escapeHtml(r[0])}</th><td>${escapeHtml(r[1])}</td></tr>`).join('');
  return `<table class="river-m2-table"><caption class="river-sr-only">${escapeHtml(caption)}</caption><thead><tr><th scope="col">${escapeHtml(colA)}</th><th scope="col">${escapeHtml(colB)}</th></tr></thead><tbody>${bodyRows}</tbody></table>`;
}

function renderRankingPage(data) {
  const cfg = data.m2.ranking;
  if (!cfg) return null;
  const ver = Object.entries(cfg.verification_bonus).map(([k, v]) => [k.replace(/_/g, ' '), `+${v}`]);
  const rec = cfg.recency_bonus.map((b) => [b.label, `+${b.points}`]);
  const access = [
    [`Permanent/open access (${cfg.permanent_access.classes.join(', ')})`, `+${cfg.permanent_access.points}`],
    [`Opt-in trial (${cfg.trial_penalty.classes.join(', ')})`, String(cfg.trial_penalty.points)],
    ['Documented momentum', `up to +${cfg.momentum.max_points} (${cfg.momentum.requires})`]
  ];
  const rubric = cfg.rubric_components.map((c) => [c.key.replace(/_/g, ' '), `max ${c.max}`]);
  const body = `${header('Transparent ranking', 'river-rank-heading', 'How resources are ranked', cfg.description)}
<section class="river-section"><div class="river-container">
  <p>Score = quality rubric (0-100) × <strong>${escapeHtml(String(cfg.rubric_weight))}</strong> + the bonuses below, clamped to 0-100. Config version <code>${escapeHtml(cfg.version)}</code>, published as <a href="/freebies/data/ranking.json">ranking.json</a>. Every resource detail page lists its own "Why ranked" reasons. During catalog refinement, each resource's <code>rubric.total</code> is scored across the 100-point rubric below and scaled by <code>${escapeHtml(String(cfg.rubric_weight))}</code>.</p>
  <h2>Rubric components (sum to 100)</h2>${rankingTable('Rubric components summing to 100', 'Component', 'Max points', rubric)}
  <h2>Verification level bonus</h2>${rankingTable('Verification level bonus points', 'Verification level', 'Points', ver)}
  <h2>Recency of upstream update</h2>${rankingTable('Recency bonus bands', 'Recency band', 'Points', rec)}
  <h2>Access and momentum</h2>${rankingTable('Access and momentum modifiers', 'Signal', 'Points', access)}
  <h2>Never used</h2><ul>${cfg.never_used.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
</div></section>`;
  return renderRiverPageShell({
    currentPath: '/freebies/ranking/', activeNav: 'about',
    title: 'How ranking works', titleSuffix: '',
    description: 'Published ranking weights and the evidence signals used. No user ratings, no fake trending.', body
  });
}

function buildM2Pages(data) {
  const pages = [
    renderEffortIndexPage(data),
    renderQuickWinsIndexPage(data),
    renderAlternativesIndexPage(data)
  ];
  const ranking = renderRankingPage(data);
  if (ranking) pages.push(ranking);
  for (const m of data.m2.modes) pages.push(renderEffortModePage(m, data));
  for (const c of data.m2.collections) pages.push(renderQuickWinPage(c, data));
  for (const a of data.m2.resolvedAlternatives) pages.push(renderAlternativePage(a));
  return pages;
}

module.exports = { buildM2Pages, renderRankingPage };
