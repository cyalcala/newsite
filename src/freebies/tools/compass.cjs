'use strict';

// River Compass (/freebies/compass/) and River Signal (/freebies/signal/).
// Both are read-only views over the already-published catalog snapshot. Compass ranks with
// a transparent weighted mean (public/compass-score.mjs); Signal reports verification
// freshness, unknown rights, field-level differences recorded in the change log and
// withdrawals. Nothing is fetched at runtime except same-origin /freebies/data/*.json.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { escapeHtml, escapeAttr } = require('../escape.cjs');
const { shell, intro } = require('./page.cjs');

const root = path.resolve(__dirname, '..', '..', '..');
let cached = null;
function loadCompassData() {
  if (!cached) cached = JSON.parse(execFileSync(process.execPath, [path.join(root, 'scripts', 'compass-data.mjs')], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  return cached;
}

const pct = (v) => (v === null || v === undefined ? 'Unknown' : `${Math.round(v * 100)}%`);
const yesNo = (v) => (v === true ? 'Yes' : v === false ? 'No' : 'Unknown');
const RIGHTS = { allowed: 'Commercial use allowed', restricted: 'Commercial use restricted', noncommercial_only: 'Non-commercial only' };
const ACCESS = { osi_open_source: 'Open source', free_hosted_no_expiry: 'Free, no expiry', genuinely_free_membership: 'Free membership', source_available: 'Source available', free_public_with_optional_paid: 'Free with optional paid', free_tier_limited: 'Limited free tier', personal_noncommercial: 'Free for personal use', freemium: 'Freemium', application_gated_free: 'Free after application', free_credits_expiring: 'Expiring credits' };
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
<p class="rt-tags"><span>${escapeHtml(ACCESS[item.access_class] || 'Access type unknown')}</span><span>${escapeHtml(RIGHTS[item.commercial_use] || 'Commercial use unknown')}</span><span>Phone: ${yesNo(item.phone_friendly)}</span><span>Needs GPU: ${yesNo(item.gpu_required)}</span><span>Verified ${escapeHtml(date(item.last_verified))}</span></p>
<p class="rt-why">${escapeHtml(ranked.why)}</p>
<details><summary>Why this score</summary>${factorBars(item, factors)}${item.limits ? `<p><strong>Published limits:</strong> ${escapeHtml(item.limits)}</p>` : ''}</details>
</article></li>`;
}

function renderCompass({ compass }) {
  const bySlug = new Map(compass.items.map((i) => [i.slug, i]));
  const first = compass.defaultRanking.slice(0, 40);
  const weights = compass.factors.map((f) => `<div class="rt-weight"><label for="w-${f.id}">${escapeHtml(f.label)}</label>
<input type="range" id="w-${f.id}" name="w-${f.id}" min="0" max="5" step="1" value="${compass.defaultWeights[f.id]}" data-weight="${f.id}" aria-describedby="wh-${f.id}"><output for="w-${f.id}">${compass.defaultWeights[f.id]}</output>
<p id="wh-${f.id}" class="rt-quiet">${escapeHtml(f.help)}</p></div>`).join('');
  const body = `${intro({ byline: 'River Compass', title: 'Find the free tool that fits,<br> and see why.',
    lede: `Compass ranks ${compass.items.length} verified free resources by what you care about: real free access, account friction, your device, commercial rights, openness, source confidence and freshness. Every factor comes from published evidence; anything unknown is shown as Unknown and never guessed.`,
    extra: `<p class="rt-facts"><span>Catalog version ${escapeHtml(String(compass.catalogVersion ?? 'Unknown'))}</span><span>Built ${escapeHtml(date(compass.asOf))}</span><span>No tracking</span></p>` })}
<section class="rt-paper" aria-labelledby="rt-compass-ask"><h2 id="rt-compass-ask">What do you need?</h2>
<form id="rt-compass" class="rt-compass-form" action="/freebies/compass/" data-compass>
<div class="rt-filter-row"><label class="rt-visually-hidden" for="cq">Task or keyword</label><input id="cq" name="q" type="search" maxlength="120" placeholder="e.g. invoices, transcribe, logo, python" autocomplete="off">
<label class="rt-visually-hidden" for="cj">Journey</label><select id="cj" name="journey"><option value="">Any journey</option>${compass.journeys.map((j) => `<option value="${escapeAttr(j.id)}">${escapeHtml(j.title)}</option>`).join('')}</select></div>
<fieldset class="rt-reqs"><legend>Must have</legend>
<label><input type="checkbox" name="commercial" value="1"> Commercial use allowed</label>
<label><input type="checkbox" name="noAccount" value="1"> No account needed</label>
<label><input type="checkbox" name="phone" value="1"> Works on a phone</label>
<label><input type="checkbox" name="noGpu" value="1"> No GPU needed</label>
<label><input type="checkbox" name="open" value="1"> Open or source-available</label></fieldset>
<details class="rt-weights"><summary>Adjust what matters (weights 0–5)</summary>${weights}<p><button type="button" data-reset-weights>Reset weights</button></p></details>
<noscript><p><button type="submit">Search</button> Ranking with your own weights needs JavaScript; the list below uses the default weights.</p></noscript>
</form>
<p class="rt-quiet">Score = weighted average of the factors (each 0–100%). Unknown factors count as 0, so missing evidence never helps a listing. Must-have filters only remove listings; they never reorder the rest.</p>
<p id="rt-compass-status" role="status" class="rt-quiet">Showing the top ${first.length} of ${compass.items.length} with default weights.</p>
<ol id="rt-compass-list" class="rt-compass-list">${first.map((r) => resultItem(bySlug.get(r.slug), r, compass.factors)).join('')}</ol>
<p><button type="button" id="rt-compass-more" hidden>Show more</button></p>
<p class="rt-quiet"><a href="/freebies/data/compass.json">Compass data (JSON)</a> · <a href="/freebies/catalog/">Full catalog search</a> · <a href="/freebies/signal/">What changed (Signal)</a></p></section>`;
  return shell({ currentPath: '/freebies/compass/', title: 'River Compass — transparent ranking of free AI tools', description: `Rank ${compass.items.length} verified free resources by cost, account friction, device fit, commercial rights and freshness, with every factor explained.`, body, current: 'compass' });
}

function listOf(entries, render, empty) {
  return entries.length ? `<ul class="rt-signal-list">${entries.map(render).join('')}</ul>` : `<p class="rt-quiet">${empty}</p>`;
}

function renderSignal({ signal }) {
  const c = signal.counts;
  const fmt = (v) => (v === null ? 'none' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
  const body = `${intro({ byline: 'River Signal', title: 'What changed,<br> and what needs checking.', art: false,
    lede: `Signal reads River’s published catalog and change log. It reports how recently each listing was verified, where commercial-use terms are unknown, field-level changes recorded between catalog versions, and withdrawals. It never guesses; it only reports what the catalog records.` })}
<section class="rt-paper" aria-labelledby="sig-h"><h2 id="sig-h">Catalog health on ${escapeHtml(date(signal.asOf))}</h2>
<ul class="rt-stats">
<li><strong>${c.fresh}</strong><span>verified in the last 30 days</span></li>
<li><strong>${c.due}</strong><span>due for re-check (31–90 days)</span></li>
<li><strong>${c.stale}</strong><span>stale (over 90 days)</span></li>
<li><strong>${c.unknownRights}</strong><span>with unknown commercial-use terms</span></li>
<li><strong>${c.material}</strong><span>recorded changes to free terms</span></li>
<li><strong>${c.withdrawn}</strong><span>withdrawn</span></li></ul>
<p class="rt-quiet">Freshness is measured from each listing’s last verification date to the catalog build date, not to the day you read this page.</p></section>
<section class="rt-paper" aria-labelledby="sig-m"><h2 id="sig-m">Changes to free terms</h2>
<p>Signal compares the resource snapshots stored with consecutive change-log entries for access type, limits, what is free, upsells, registration, licence, commercial use and device needs.</p>
${listOf(signal.material, (m) => `<li><a href="${escapeAttr(m.href)}">${escapeHtml(m.title)}</a> <span class="rt-quiet">version ${m.from_version} → ${m.catalog_version}, ${escapeHtml(date(m.at))}</span><ul>${m.changes.map((d) => `<li>${escapeHtml(d.label)}: <del>${escapeHtml(fmt(d.before))}</del> → <ins>${escapeHtml(fmt(d.after))}</ins></li>`).join('')}</ul></li>`,
    `No field-level differences in these terms are recorded between consecutive change-log snapshots in catalog ${escapeHtml(date(signal.asOf))}. See <a href="/freebies/latest/">Latest</a> for every publication and update.`)}</section>
<section class="rt-paper" aria-labelledby="sig-w"><h2 id="sig-w">Withdrawn</h2>
${listOf(signal.withdrawn, (w) => `<li>${escapeHtml(w.title)} <span class="rt-quiet">withdrawn ${escapeHtml(date(w.at))} (version ${w.catalog_version})</span> · <a href="${escapeAttr(w.href)}">notice</a></li>`, 'Nothing has been withdrawn.')}</section>
<section class="rt-paper" aria-labelledby="sig-d"><h2 id="sig-d">Due for re-check</h2>
${listOf([...signal.freshness.stale, ...signal.freshness.due], (f) => `<li><a href="/freebies/r/${escapeAttr(f.slug)}/">${escapeHtml(f.title)}</a> <span class="rt-quiet">last verified ${escapeHtml(date(f.last_verified))} (${f.days} days)</span></li>`, 'Every listing was verified within 30 days of this catalog build.')}</section>
<section class="rt-paper" aria-labelledby="sig-u"><h2 id="sig-u">Commercial use unknown <span class="rt-count">${c.unknownRights}</span></h2>
<p>These listings do not publish terms River could verify for commercial use. Check the publisher’s terms before using them for paid work.</p>
<details><summary>Show all ${c.unknownRights}</summary>${listOf(signal.unknownRights, (u) => `<li><a href="/freebies/r/${escapeAttr(u.slug)}/">${escapeHtml(u.title)}</a></li>`, 'None.')}</details>
<p class="rt-quiet"><a href="/freebies/data/signal.json">Signal data (JSON)</a> · <a href="/freebies/feed.xml">RSS feed</a></p></section>`;
  return shell({ currentPath: '/freebies/signal/', title: 'River Signal — freshness and changes in free AI tools', description: 'Verification freshness, unknown commercial-use terms, changes to free terms and withdrawals across River’s verified catalog.', body, current: 'signal' });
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
