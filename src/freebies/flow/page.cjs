'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { renderRiverPageShell } = require('../templates/layout.cjs');
const { ACCESS_LABELS } = require('../data.cjs');
const { escapeHtml } = require('../escape.cjs');
const toolkit = require('../toolkit/pages.cjs');

const base = '/freebies/flow/';
const kindLabels = {
  workflow: 'Workflows', tool: 'Native tools', resource: 'External resources',
  prompt: 'Prompts', template: 'Templates',
};
const templates = [
  ['client-handoff.md', 'Client handoff checklist'], ['work-sample.md', 'Freelance work sample'],
  ['storyboard.csv', 'Storyboard spreadsheet'], ['captions.srt', 'Subtitle timing sample'],
  ['faq-checks.json', 'FAQ response checks'], ['enquiry-workflow.json', 'Enquiry workflow template'],
];
function buildIndex(data) {
  const entries = [];
  function add(kind, url, title, note) {
    entries.push({ kind, url, title, note });
  }
  add('workflow', base + '#flow-drop', 'Prepare photos for submission', 'Resize photos and assemble a compact A4 PDF on this device.');
  for (const item of toolkit.items.slice(1)) add('tool', toolkit.getPath(item), item.name, item.description);
  for (const page of require('../lab/pages.cjs').filter((item) => item.path !== '/freebies/lab/')) {
    add('tool', page.path, page.title.replace(/ \(L\d+\)$/, ''), page.description);
  }
  for (const kit of data.kits) add('workflow', '/freebies/kits/' + kit.slug + '/', kit.title, kit.goal || kit.summary);
  for (const card of require('../pocket/cards.json')) {
    add('prompt', require('../pocket/page.cjs').page.path + '#' + card.id, card.title, card.ask);
  }
  for (const [file, label] of templates) add('template', '/freebies/sharing/river-library/' + file, label, 'River Library download · ' + file.split('.').pop().toUpperCase());
  for (const r of data.defaultVisibleResources) {
    const license = r.license?.spdx || r.license?.code || r.license?.content || 'Unknown';
    const date = r.verification?.last_verified_at?.slice(0, 10) || 'Unknown';
    add('resource', '/freebies/r/' + r.slug + '/', r.title,
      [r.summary, ACCESS_LABELS[r.access.class], r.access.limits, 'Licence: ' + license, 'Checked: ' + date].filter(Boolean).join(' · '));
  }
  return entries;
}
function renderFlow(data) {
  const options = Object.entries(kindLabels).map(([key, label]) => '<option value="' + key + '">' + escapeHtml(label) + '</option>').join('');
  return renderRiverPageShell({
    currentPath: base, title: 'River Flow', description: 'Prepare photos for submission and find free tools, prompts and templates.',
    css: ['/freebies/river.css', base + 'flow.css'], js: ['/freebies/river.js', base + 'flow.js'],
    body: `<div class="river-flow">
<header class="flow-intro"><div><p class="flow-byline">River Flow</p><h1>Prepare photos<br> for submission</h1>
<p>Turn receipts, certificates or work samples into one A4 PDF. Your photos stay on this device.</p>
<a href="#flow-directory">Find other tools and workflows ↓</a></div>
<picture><source media="(max-width: 640px)" srcset="/freebies/assets/reference-river-mobile.avif">
<img src="/freebies/assets/reference-river.avif" width="1280" height="720" alt="A headphone-wearing explorer and her cat beside the mountain river."></picture></header>
<section class="flow-paper" aria-labelledby="flow-photo-title"><h2 id="flow-photo-title">Your photo packet</h2>
<noscript><p>Enable JavaScript to process photos on this device. The River directory below also works without it.</p></noscript>
<div id="flow-drop"><label for="flow-files">Choose photos</label><input type="file" id="flow-files" accept="image/jpeg,image/png" multiple aria-describedby="flow-limits">
<p id="flow-limits">Choose or drop up to 8 JPEG or still PNG files. Maximum 8 MiB and 16 megapixels per photo, 24 MiB total. One photo per page, in selection order.</p></div>
<p role="status" id="flow-status"></p>
<button type="button" id="flow-cancel" hidden>Cancel</button>
<div id="flow-output" hidden><h3>Preview</h3><div id="flow-preview"></div>
<a class="flow-action" id="flow-download" download="river-photo-packet.pdf">Download PDF</a>
<button type="button" id="flow-clear">Clear photos</button></div>
<details><summary>How River prepares your PDF</summary><p>Photos fit inside A4 pages with their proportions intact. The longest edge is limited to 1,600 pixels. Transparent areas become white. River leaves the source files alone and omits their original camera and location metadata. Check the preview for legibility before sending.</p></details>
<button id="flow-offline" type="button" hidden>Keep this workflow offline</button><p id="flow-offline-status" role="status"></p>
</section>
<section class="flow-paper" id="flow-directory" aria-labelledby="flow-dir-title"><h2 id="flow-dir-title">Find your next freebie</h2>
<form id="flow-form" role="search" action="/freebies/catalog/"><label for="flow-search">Search the River</label><button type="button" id="flow-open-palette" hidden>Quick search <kbd>Ctrl / ⌘ K</kbd></button>
<div class="flow-search-row"><input type="search" id="flow-search" name="q" placeholder="Try captions, portfolio or image" maxlength="180"><button type="submit">Search</button></div>
<div class="flow-filters" hidden><label>Category<select id="flow-kind"><option value="">All categories</option>${options}</select></label>
<label>Collection<select id="flow-favorites"><option value="">All entries</option><option value="favorite">Favorites</option><option value="recent">Recently opened</option></select></label></div></form>
<p role="status" id="flow-count"></p><ul id="flow-results"></ul><button id="flow-more" type="button" hidden>Show more results</button>
<p><a href="/freebies/catalog/">Open the verified catalog</a> · <a href="/freebies/toolkit/">Download the Field Kit</a></p></section>
<dialog id="flow-palette" aria-labelledby="flow-command-title"><form method="dialog"><h2 id="flow-command-title">Search the River</h2><label for="flow-command">Find a tool or workflow</label><input type="search" id="flow-command" maxlength="180"><p role="status" id="flow-command-count"></p><ul id="flow-matches"></ul><button>Close search</button></form></dialog></div>`,
  });
}
function emitOfflineManifest(buildDirectory, {sharedBase = ''} = {}) {
  const root = path.resolve(buildDirectory);
  const directory = path.join(root, 'freebies/flow');
  const files = fs.readdirSync(directory, { recursive: true }).filter(name => fs.statSync(path.join(directory, name)).isFile()
    && !['sw.js','offline-cache.json'].includes(name)).map(name => base + name.split(path.sep).join('/'));
  files.push(sharedBase + '/site.css',sharedBase + '/site.js','/freebies/river.css','/freebies/river.js','/favicon.svg',
    '/freebies/assets/reference-river-mobile.avif','/freebies/assets/reference-river.avif');
  const fontPath = sharedBase ? sharedBase + '/fonts/' : '/assets/fonts/';
  const fontDir = path.join(root, fontPath);
  if (fs.existsSync(fontDir)) {
    for (const file of fs.readdirSync(fontDir)) files.push(fontPath + file);
  }
  // Synthetic build fixtures may omit portfolio fonts and art.
  const available = files.filter((url) => fs.existsSync(path.join(root, url))).sort();
  const hash = crypto.createHash('sha256');
  for (const url of available) hash.update(url).update(fs.readFileSync(path.join(root, url)));
  const version = hash.digest('hex');
  fs.writeFileSync(path.join(directory,'offline-cache.json'), JSON.stringify({version, files: available}));
  const worker = fs.readFileSync(path.join(__dirname,'public/sw.js'), 'utf8');
  fs.writeFileSync(path.join(directory,'sw.js'), worker.replace('__BUILD_DIGEST__', version));
}
module.exports = {renderFlow, buildIndex, emitOfflineManifest};
