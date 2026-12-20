'use strict';

// River Compass (/freebies/compass/) and River Signal (/freebies/signal/).
// Both are read-only views over the already-published catalog snapshot and offer layer.
// Compass supports transparent weighted ranking (compass-score.mjs) plus deterministic
// English/Taglish outcome search (outcome-search.mjs) and compare-up-to-3.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { escapeHtml, escapeAttr, safeHref } = require('../escape.cjs');
const { shell, intro } = require('./page.cjs');

const root = path.resolve(__dirname, '..', '..', '..');
let cached = null;
function loadCompassData() {
  if (!cached) {
    cached = JSON.parse(
      execFileSync(process.execPath, [path.join(root, 'scripts', 'compass-data.mjs')], {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024
      })
    );
  }
  return cached;
}

const pct = (v) => (v === null || v === undefined ? 'Unknown' : `${Math.round(v * 100)}%`);
const yesNo = (v) => (v === true ? 'Yes' : v === false ? 'No' : 'Unknown');
const RIGHTS = {
  allowed: 'Commercial use allowed',
  restricted: 'Commercial use restricted',
  noncommercial_only: 'Non-commercial only'
};
const ACCESS = {
  osi_open_source: 'Open source',
  free_hosted_no_expiry: 'Free, no expiry',
  genuinely_free_membership: 'Free membership',
  source_available: 'Source available',
  free_public_with_optional_paid: 'Free with optional paid',
  free_tier_limited: 'Limited free tier',
  personal_noncommercial: 'Free for personal use',
  freemium: 'Freemium',
  application_gated_free: 'Free after application',
  free_credits_expiring: 'Expiring credits'
};
const date = (iso) => (iso ? String(iso).slice(0, 10) : 'Unknown');

function factorBars(item, factors) {
  return `<dl class="rt-factors">${factors.map((f) => {
    const v = item.factors[f.id];
    return `<div><dt>${escapeHtml(f.label)}</dt><dd>${v === null ? '<span class="rt-unknown">Unknown</span>' : `<meter min="0" max="1" value="${v}" aria-label="${escapeAttr(f.label)}"></meter> <span>${pct(v)}</span>`}</dd></div>`;
  }).join('')}</dl>`;
}

function resultItem(item, ranked, factors) {
  return `<li class="rt-compass-item" data-slug="${escapeAttr(item.slug)}"><article>
<h3><a href="${escapeAttr(item.url)}">${escapeHtml(item.title)}</a> <span class="rt-score" title="Compass score">${Math.round(ranked.score * 100)}</span></h3>
<p>${escapeHtml(item.summary)}</p>
<p class="rt-tags"><span>${escapeHtml(ACCESS[item.access_class] || 'Access type unknown')}</span><span>${escapeHtml(RIGHTS[item.commercial_use] || 'Commercial use unknown')}</span><span>Phone: ${yesNo(item.phone_friendly)}</span><span>Needs GPU: ${yesNo(item.gpu_required)}</span><span>Checked ${escapeHtml(date(item.last_verified))}</span></p>
<p class="rt-why">${escapeHtml(ranked.why)}</p>
<p class="rt-item-actions"><a href="${escapeAttr(safeHref(item.canonical_url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.action_verb || 'Open provider')} ↗</a> · <label class="rt-compare-pick"><input type="checkbox" data-compare-slug="${escapeAttr(item.slug)}"> Compare</label></p>
<details><summary>Why this score</summary>${factorBars(item, factors)}${item.limits ? `<p><strong>Published limits:</strong> ${escapeHtml(item.limits)}</p>` : ''}</details>
</article></li>`;
}

function renderCompass({ compass }) {
  const bySlug = new Map(compass.items.map((i) => [i.slug, i]));
  const first = compass.defaultRanking.slice(0, 40);
  const weights = compass.factors.map((f) => `<div class="rt-weight"><label for="w-${f.id}">${escapeHtml(f.label)}</label>
<input type="range" id="w-${f.id}" name="w-${f.id}" min="0" max="5" step="1" value="${compass.defaultWeights[f.id]}" data-weight="${f.id}" aria-describedby="wh-${f.id}"><output for="w-${f.id}">${compass.defaultWeights[f.id]}</output>
<p id="wh-${f.id}" class="rt-quiet">${escapeHtml(f.help)}</p></div>`).join('');

  const body = `${intro({
    byline: 'River Compass',
    title: 'Find the free tool that fits,<br> and see why.',
    lede: `Compass searches and ranks ${compass.items.length} verified free resources by outcome, device fit, free limits, commercial rights, privacy, and recency. Understands English and Taglish task phrases ("walang watermark", "walang upload", "phone lang", "no GPU"). Unknown evidence stays Unknown and never earns a confirmed match.`,
    extra: `<p class="rt-facts"><span>Catalog version ${escapeHtml(String(compass.catalogVersion ?? 'Unknown'))}</span><span>Built ${escapeHtml(date(compass.asOf))}</span><span>No tracking</span></p>`
  })}
<section class="rt-paper" aria-label="What do you need?"><h2 id="rt-compass-ask">What do you need to finish today?</h2>
<form id="rt-compass" class="rt-compass-form" action="/freebies/compass/" data-compass>
<div class="rt-filter-row"><label class="rt-visually-hidden" for="cq">Task, language, or constraint</label><input id="cq" name="q" type="search" maxlength="160" placeholder="e.g. transcribe 1-hour meeting SRT, walang watermark video editor, OCR no upload" autocomplete="off">
<label class="rt-visually-hidden" for="cj">Journey</label><select id="cj" name="journey"><option value="">Any journey</option>${compass.journeys.map((j) => `<option value="${escapeAttr(j.id)}">${escapeHtml(j.title)}</option>`).join('')}</select></div>
<fieldset class="rt-reqs"><legend>Must have (positive proof required)</legend>
<label><input type="checkbox" name="commercial" value="1"> Commercial use allowed</label>
<label><input type="checkbox" name="noAccount" value="1"> No account needed</label>
<label><input type="checkbox" name="phone" value="1"> Works on a phone</label>
<label><input type="checkbox" name="noGpu" value="1"> No GPU needed</label>
<label><input type="checkbox" name="open" value="1"> Open or source-available</label>
<label><input type="checkbox" name="noWatermark" value="1"> No watermark</label>
<label><input type="checkbox" name="noUpload" value="1"> No upload (stays on device)</label>
<label><input type="checkbox" name="noCard" value="1"> No credit card</label>
<label><input type="checkbox" name="freeCertificate" value="1"> Free certificate</label>
<label><input type="checkbox" name="aiOnly" value="1"> AI-native only</label></fieldset>
<details class="rt-weights"><summary>Adjust ranking weights (0–5)</summary>${weights}<p><button type="button" data-reset-weights>Reset weights</button></p></details>
<noscript><p><button type="submit">Search</button> Interactive outcome filtering and compare-up-to-3 need JavaScript; browse <a href="/freebies/catalog/">Catalog</a>, <a href="/freebies/guides/">Decision Guides</a>, or <a href="/freebies/paths/">End-to-End Paths</a> without JavaScript.</p></noscript>
</form>
<div id="rt-compass-notices" class="rt-notice" aria-live="polite" hidden></div>
<section id="rt-compass-compare" class="rt-compare" aria-labelledby="rt-compare-h" hidden>
  <div class="rt-compare-head"><h3 id="rt-compare-h">Compare up to 3 options</h3><button type="button" id="rt-compare-clear">Clear comparison</button></div>
  <div id="rt-compare-body"></div>
</section>
<p class="rt-quiet">Eligibility applies first, hard constraints require positive evidence, and unknowns never count as confirmed matches.</p>
<p id="rt-compass-status" role="status" class="rt-quiet">Showing the top ${first.length} of ${compass.items.length} with default weights.</p>
<div id="rt-compass-abstention" class="rt-abstain" hidden></div>
<ol id="rt-compass-list" class="rt-compass-list">${first.map((r) => resultItem(bySlug.get(r.slug), r, compass.factors)).join('')}</ol>
<details id="rt-compass-unverified" class="rt-unverified" hidden><summary id="rt-unverified-summary">Unverified for one or more requested constraints</summary><p class="rt-quiet">These match the task without failing any requirement, but lack positive proof for at least one requested constraint. Verify directly on the provider page before relying on them.</p><ul id="rt-unverified-list" class="rt-signal-list"></ul></details>
<p><button type="button" id="rt-compass-more" hidden>Show more</button></p>
<p class="rt-quiet"><a href="/freebies/data/compass.json">Compass data (JSON)</a> · <a href="/freebies/guides/">25 Decision Guides</a> · <a href="/freebies/paths/">8 End-to-End Paths</a> · <a href="/freebies/signal/">What changed (Signal)</a></p></section>`;

  return shell({
    currentPath: '/freebies/compass/',
    title: 'River Compass — outcome search & transparent ranking of free AI tools',
    description: `Search and compare ${compass.items.length} verified free resources by task outcome, free limits, device fit, privacy, and commercial rights.`,
    body,
    current: 'compass'
  });
}

function listOf(entries, render, empty) {
  return entries.length ? `<ul class="rt-signal-list">${entries.map(render).join('')}</ul>` : `<p class="rt-quiet">${empty}</p>`;
}

function renderSignal({ signal }) {
  const c = signal.counts;
  const fmt = (v) => (v === null ? 'none' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
  const body = `${intro({
    byline: 'River Signal',
    title: 'What changed,<br> and what needs checking.',
    art: false,
    lede: `Signal tracks accepted change events, review schedules, unknown commercial terms, and withdrawals across River’s catalog. Routine unchanged checks stay separate from substantive changes. All dates are UTC with Asia/Manila editorial windows.`
  })}
<section id="saved-impact" class="rt-paper" aria-labelledby="sig-saved-h">
  <h2 id="sig-saved-h">Since your last visit &amp; saved-tool impacts</h2>
  <p id="rt-signal-cursor" class="rt-quiet">Release snapshot v${escapeHtml(String(signal.catalogVersion ?? 'Unknown'))} (checked ${escapeHtml(date(signal.asOf))}). Save items anywhere on River to highlight changes affecting tools you rely on.</p>
  <div id="rt-signal-saved-list"></div>
  <div class="rt-actions"><button type="button" id="rt-signal-ack" hidden>Mark v${escapeHtml(String(signal.catalogVersion ?? ''))} as seen</button> <button type="button" id="rt-signal-reset" hidden>Reset visit cursor</button></div>
</section>
<section class="rt-paper" aria-labelledby="sig-h"><h2 id="sig-h">Catalog health on ${escapeHtml(date(signal.asOf))}</h2>
<ul class="rt-stats">
<li><strong>${c.fresh}</strong><span>verified in the last 30 days</span></li>
<li><strong>${c.due}</strong><span>due for re-check (31–90 days)</span></li>
<li><strong>${c.stale}</strong><span>stale (over 90 days)</span></li>
<li><strong>${c.unknownRights}</strong><span>with unknown commercial-use terms</span></li>
<li><strong>${c.material}</strong><span>recorded changes to free terms</span></li>
<li><strong>${c.withdrawn}</strong><span>withdrawn</span></li></ul>
<p class="rt-quiet">Freshness is measured from each listing’s last verification date to the catalog build date (${escapeHtml(date(signal.asOf))}), never to a synthetic relative clock. Review schedule cohorts: <strong>${c.cohort30}</strong> in 30-day volatile tier cohort; <strong>${c.unknownRegion}</strong> records keep region scope labeled <code>Unknown</code> rather than guessing.</p></section>
<section class="rt-paper" aria-labelledby="sig-m"><h2 id="sig-m">Substantive changes to free terms &amp; evidence</h2>
<p>Every change records changed date, last checked date, old → new values, task impact, source link, verification method, and next action.</p>
${listOf(
  signal.material,
  (m) => `<li><strong><a href="${escapeAttr(m.href)}">${escapeHtml(m.title)}</a></strong> <span class="rt-quiet">${m.event_type ? `[${escapeHtml(m.event_type)}] · ` : ''}v${m.from_version} → v${m.catalog_version} · Changed ${escapeHtml(date(m.at))}${m.last_checked_at ? ` · Last checked ${escapeHtml(date(m.last_checked_at))}` : ''}${m.published_at ? ` · Published ${escapeHtml(date(m.published_at))}` : ''}</span>${m.task_impact ? `<p>${escapeHtml(m.task_impact)}</p>` : ''}<ul>${m.changes.map((d) => `<li>${escapeHtml(d.label)}: <del>${escapeHtml(fmt(d.before))}</del> → <ins>${escapeHtml(fmt(d.after))}</ins></li>`).join('')}</ul>${m.next_action ? `<p class="rt-quiet"><strong>Next action:</strong> ${escapeHtml(m.next_action)}${m.source_url ? ` · <a href="${escapeAttr(safeHref(m.source_url))}" target="_blank" rel="noopener noreferrer">Source ↗</a>` : ''}${m.verification_method ? ` (${escapeHtml(m.verification_method)})` : ''}</p>` : ''}</li>`,
  `No field-level differences in these terms are recorded between consecutive change-log snapshots as of ${escapeHtml(date(signal.asOf))}. See <a href="/freebies/latest/">Latest</a> for every publication and update.`
)}</section>
<section class="rt-paper" aria-labelledby="sig-w"><h2 id="sig-w">Withdrawn</h2>
${listOf(signal.withdrawn, (w) => `<li>${escapeHtml(w.title)} <span class="rt-quiet">withdrawn ${escapeHtml(date(w.at))} (version ${w.catalog_version})</span> · <a href="${escapeAttr(w.href)}">safe notice &amp; fallback</a></li>`, 'Nothing has been withdrawn.')}</section>
<section class="rt-paper" aria-labelledby="sig-d"><h2 id="sig-d">Due for re-check</h2>
${listOf([...signal.freshness.stale, ...signal.freshness.due], (f) => `<li><a href="/freebies/r/${escapeAttr(f.slug)}/">${escapeHtml(f.title)}</a> <span class="rt-quiet">last verified ${escapeHtml(date(f.last_verified))} (${f.days} days)</span></li>`, 'Every listing was verified within 30 days of this catalog build.')}</section>
<section class="rt-paper" aria-labelledby="sig-u"><h2 id="sig-u">Commercial use unknown <span class="rt-count">${c.unknownRights}</span></h2>
<p>These listings do not publish terms River could verify for commercial use. Check the publisher’s terms before using them for paid work.</p>
<details><summary>Show all ${c.unknownRights}</summary>${listOf(signal.unknownRights, (u) => `<li><a href="/freebies/r/${escapeAttr(u.slug)}/">${escapeHtml(u.title)}</a></li>`, 'None.')}</details>
<p class="rt-quiet"><a href="/freebies/data/signal.json">Signal data (JSON)</a> · <a href="/freebies/data/changes.json">Change ledger (JSON)</a> · <a href="/freebies/feed.xml">RSS feed</a></p></section>`;

  return shell({
    currentPath: '/freebies/signal/',
    title: 'River Signal — freshness, saved-item impacts & free-tier changes',
    description: 'Verification freshness, review cohorts, saved-item restriction alerts, unknown commercial terms, and substantive free-tier changes.',
    body,
    current: 'signal'
  });
}

function buildCompassPages() {
  const data = loadCompassData();
  return [renderCompass(data), renderSignal(data)];
}

function emitCompassData(buildRoot) {
  const data = loadCompassData();
  const dir = path.join(buildRoot, 'freebies', 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'compass.json'), JSON.stringify(data.compass));
  fs.writeFileSync(path.join(dir, 'signal.json'), JSON.stringify(data.signal));
}

module.exports = { buildCompassPages, emitCompassData, loadCompassData };
