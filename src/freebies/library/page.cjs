'use strict';

const { escapeHtml, escapeAttr } = require('../escape.cjs');
const { renderRiverPageShell } = require('../templates/layout.cjs');
const packs = require('./packs.json');
const topics = require('./topics.json');
const editions = require('./editions.json');
const base = '/freebies/sharing/river-library/';

function renderPack(slug) {
  const pack = Object.hasOwn(packs, slug) && packs[slug];
  if (!pack) return '';
  return `<aside class="river-editorial-panel"><h2>${escapeHtml(pack.title)}</h2><p>${escapeHtml(pack.steps)}</p><a class="river-btn river-btn-primary" download href="${base}${escapeAttr(pack.file)}">Download practice file · ${escapeHtml(pack.file.split('.').pop().toUpperCase())}</a></aside>`;
}

function resourceLink(r) {
  return `<a href="/freebies/r/${encodeURIComponent(r.slug)}/">${escapeHtml(r.title)}</a>`;
}

function renderLibrary(data) {
  const visible = new Map(data.defaultVisibleResources.map(r => [r.slug, r]));
  const tasks = topics.map(([name, title, brief, limits, slugs]) => {
    const links = slugs.map(s => visible.get(s)).filter(Boolean).map(resourceLink);
    return `<details class="river-editorial-panel"><summary><strong>${escapeHtml(name)}</strong> · ${escapeHtml(title)}</summary><p>${escapeHtml(brief)}</p><p>${escapeHtml(limits)}</p>${links.length ? `<p>${links.join(' · ')}</p>` : ''}</details>`;
  }).join('');
  const kitList = Object.entries(packs).filter(([slug]) => data.kitsBySlug.has(slug)).map(([slug,p]) =>
    `<article class="river-editorial-panel"><h3><a href="/freebies/kits/${slug}/">${escapeHtml(p.title)}</a></h3><p>${escapeHtml(p.steps)}</p><a class="library-download" download href="${base}${escapeAttr(p.file)}">Download ${escapeHtml(p.file)}</a></article>`).join('');
  const groups = new Map();
  for (const r of visible.values()) {
    if (r.source_id !== 'mcstumble') continue;
    const key = r.tags.find(t => t !== 'mcstumble') || 'tools';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const toolGroups = [...groups].sort(([a],[b]) => a.localeCompare(b)).map(([group,rows]) => `<details class="river-editorial-panel"><summary>${escapeHtml(group)} · ${rows.length} tools</summary><ul>${rows.sort((a,b)=>a.title.localeCompare(b.title)).map(r => `<li>${resourceLink(r)}<p>${escapeHtml(r.summary)}</p></li>`).join('')}</ul></details>`).join('');
  const classics = ['inkscape','krita','handbrake','vlc','libreoffice','zotero','drawio','mit-ocw'].map(s=>visible.get(s)).filter(Boolean);
  const quote = data.kitsBySlug.has('filipino-starter-path') ? `<aside class="library-quote" aria-label="Worked example"><img src="/freebies/assets/reference-featured.webp" width="520" height="174" alt=""><div><p class="river-kicker">A school club needs 80 programmes</p><h2>Which print shop saves ₱40?</h2><dl><div><dt>₱12 each, free pickup</dt><dd>₱960</dd></div><div><dt>₱9 each + ₱200 delivery</dt><dd>₱920</dd></div></dl><a href="/freebies/toolkit/compare/">Try it with your own quotes →</a></div></aside>` : '';
  return renderRiverPageShell({currentPath:'/freebies/library/',title:'Free tools and practice files',activeNav:'collections',css:['/freebies/river.css','/freebies/library.css'],description:'Six downloadable practice files, Filipino work examples, and free tools for twelve AI skills.',body:`
<section class="river-page-header library-cover"><div class="river-container library-intro"><div><p class="river-kicker">The River library</p><h1>What would you like to make?</h1><p class="river-lead">Write a client update, plan a product reel or test your first automation. Each practice file comes with an example and a way to check your work.</p><div class="river-detail-actions"><a class="river-btn river-btn-primary" href="#practice">Choose a practice file</a><a class="river-btn river-btn-secondary" href="/freebies/toolkit/">Try the five installable tools</a></div></div>${quote}</div></section>
<section class="river-section" id="practice"><div class="river-container"><h2>Download a practice file</h2><p class="library-note">Start with the print-shop handoff if you have a phone and a few minutes.</p><div class="river-editorial-grid">${kitList}</div></div></section>
<section class="river-section"><div class="river-container"><h2>Explore by skill</h2>${tasks}</div></section>
<section class="river-section"><div class="river-container"><h2>Tools worth keeping</h2><p>Matty McTech’s free McStumble toolbox covers small jobs you encounter along the way. Open a group to see what each tool helps you finish.</p>${toolGroups}<p><a href="https://mcstumble.com/tools">Visit the original toolbox</a></p>
<h3>Established free resources</h3><ul>${classics.map(r=>`<li>${resourceLink(r)}<p>${escapeHtml(r.summary)}</p></li>`).join('')}</ul>
<details class="river-editorial-panel"><summary>Matty’s Powerful Websites · public edition index</summary><p>These links open the author’s public edition pages. Some editions offer a preview and require a subscription to read further.</p><ul>${editions.map(([range,url])=>`<li><a href="${escapeAttr(url)}">Powerful Websites ${range}</a></li>`).join('')}</ul></details>
<p><a href="/freebies/catalog/">Search the full catalog</a> · <a href="/freebies/data/usefulness.json" download>Download the ranked evidence for all listed resources (JSON)</a></p></div></section>`});
}
module.exports = { renderLibrary, renderPack };
