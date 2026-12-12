'use strict';

// River Tools static pages: the workbench index, one page per native tool, workflows and
// the local Canvas. Every page is server-rendered (useful without JavaScript), then
// progressively enhanced by /freebies/tools/tools.js which lazily loads the engine.

const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { renderRiverPageShell } = require('../templates/layout.cjs');
const { escapeHtml, escapeAttr } = require('../escape.cjs');

const base = '/freebies/tools/';
const root = path.resolve(__dirname, '..', '..', '..');

let cached;
function loadManifest() {
  if (!cached) {
    const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'tools-manifest.mjs')], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    cached = JSON.parse(out);
  }
  return cached;
}

const CATEGORIES = [
  ['text', 'Text', 'Clean, convert, count and compare writing.'],
  ['image', 'Images', 'Resize, convert, compress and strip photo metadata.'],
  ['pdf', 'PDF', 'Merge, split, reorder, number and tidy PDF files.'],
  ['audio', 'Audio', 'Convert, trim, fade and normalise recordings.'],
  ['subtitles', 'Subtitles', 'Convert, retime and check SRT and WebVTT captions.'],
  ['json', 'JSON & data', 'Format, validate, convert and query structured data.'],
  ['spreadsheet', 'CSV & spreadsheets', 'Sort, filter, clean, join and convert tables.'],
  ['encode', 'Encode & hash', 'Base64, URL, hex, checksums and token decoding.'],
  ['developer', 'Developer', 'Colours, timestamps, IDs, URLs and formats.'],
  ['files', 'Files & archives', 'Zip, unzip and identify any file.'],
  ['freelance', 'Freelance', 'Rates, quotes, invoices and money arithmetic.'],
  ['marketing', 'Marketing', 'Links, tags, previews and copy checks.'],
  ['productivity', 'Productivity', 'Dates, time zones, plans and everyday sums.'],
  ['education', 'Learning', 'Conversions, statistics and study helpers.'],
];
const TYPE_LABEL = { none: 'Generates', text: 'Text', file: 'Any file', image: 'Image', pdf: 'PDF', audio: 'Audio', 'image[]': 'Images', 'pdf[]': 'PDFs', 'file[]': 'Files', 'audio[]': 'Audio files', 'text[]': 'Texts' };
const typeLabel = (t) => TYPE_LABEL[t] || t;
const RUNTIME_LABEL = { any: 'Runs in a background worker on this device', 'worker-canvas': 'Uses your browser’s image engine in a background worker', 'window-audio': 'Uses your browser’s audio decoder on this device' };
const PERMISSION_LABEL = {
  'read-selected-files': 'Reads only the files you choose', 'local-memory': 'Keeps data in this tab’s memory', 'crypto-random': 'Uses secure randomness — results differ each run',
  clock: 'Reads your device clock', canvas: 'Decodes images with the browser canvas', 'audio-decode': 'Decodes audio with the browser',
};

function categoryLabel(id) { return (CATEGORIES.find(([c]) => c === id) || [id, id])[1]; }
function pageFor(tool) { return base + tool.slug + '/'; }

function toolCard(tool) {
  return `<li class="rt-card" data-id="${escapeAttr(tool.id)}" data-category="${escapeAttr(tool.category)}" data-input="${escapeAttr(tool.input)}" data-terms="${escapeAttr([tool.title, tool.summary, tool.category, ...(tool.tags || [])].join(' ').toLowerCase())}">
<a href="${escapeAttr(pageFor(tool))}"><span class="rt-card-title">${escapeHtml(tool.title)}</span>
<span class="rt-card-summary">${escapeHtml(tool.summary)}</span></a>
<span class="rt-card-meta"><span>${escapeHtml(typeLabel(tool.input))} → ${escapeHtml(typeLabel(tool.output))}</span></span></li>`;
}

function intro({ byline, title, lede, art = true, extra = '' }) {
  return `<header class="rt-intro"><div><p class="rt-byline">${escapeHtml(byline)}</p><h1>${title}</h1><p class="rt-lede">${lede}</p>${extra}</div>
${art ? `<picture><source media="(max-width: 640px)" srcset="/freebies/assets/reference-river-mobile.avif">
<img src="/freebies/assets/reference-river.avif" width="1280" height="720" alt="A headphone-wearing explorer and her cat beside the mountain river." fetchpriority="high"></picture>` : ''}</header>`;
}

function subnav(current) {
  const items = [['tools', base, 'All tools'], ['workflows', base + 'workflows/', 'Workflows'], ['canvas', base + 'canvas/', 'Canvas'], ['compass', '/freebies/compass/', 'Compass'], ['signal', '/freebies/signal/', 'Signal'], ['flow', '/freebies/flow/', 'Photo packet']];
  return `<nav class="rt-subnav" aria-label="River workspace"><ul>${items.map(([id, href, label]) => `<li><a href="${href}"${id === current ? ' aria-current="page"' : ''}>${label}</a></li>`).join('')}</ul>
<button type="button" class="rt-palette-open rt-js-only" data-palette>Search <kbd>Ctrl K</kbd></button></nav>`;
}

const paletteHtml = `<dialog id="rt-palette" class="rt-palette" aria-labelledby="rt-palette-title"><form method="dialog">
<h2 id="rt-palette-title">Go to a tool or workflow</h2><label for="rt-palette-input">Search by task, file type or name</label>
<input id="rt-palette-input" type="search" autocomplete="off" maxlength="120" role="combobox" aria-expanded="true" aria-controls="rt-palette-list" aria-autocomplete="list">
<p id="rt-palette-count" role="status" class="rt-quiet"></p><ul id="rt-palette-list" role="listbox" aria-label="Matches"></ul>
<p class="rt-quiet"><kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close</p><button value="close">Close</button></form></dialog>`;

function shell({ currentPath, title, description, body, current, jsonLd }) {
  return renderRiverPageShell({
    currentPath, title, description, jsonLd,
    css: ['/freebies/river.css', base + 'tools.css'],
    js: ['/freebies/river.js', base + 'tools.js'],
    body: `<div class="river-tools" data-tools-base="${base}">${subnav(current)}${body}${paletteHtml}</div>`,
  });
}

function dropZone() {
  return `<section class="rt-paper rt-start" aria-labelledby="rt-start-title"><h2 id="rt-start-title">Start with what you have</h2>
<div class="rt-drop" id="rt-drop" data-drop><p class="rt-drop-lede">Drop files here, paste text, or</p>
<label class="rt-file-button" for="rt-any-file">Choose files</label><input id="rt-any-file" type="file" multiple class="rt-visually-hidden-input">
<p class="rt-quiet">River reads the file signature, not just its name, and suggests tools that fit. Nothing is uploaded.</p></div>
<label for="rt-paste">…or paste text</label><textarea id="rt-paste" rows="3" maxlength="2000000" placeholder="Paste a list, JSON, CSV, subtitles, a link…"></textarea>
<div id="rt-suggest" hidden><p id="rt-suggest-status" role="status"></p><ul id="rt-suggest-list" class="rt-suggest-list"></ul></div>
<div id="rt-inline" class="rt-inline" hidden></div>
<noscript><p>Detection and processing need JavaScript. Every tool below has its own page that explains what it does.</p></noscript></section>`;
}

function renderIndex(manifest) {
  const { tools, workflows } = manifest;
  const counts = Object.fromEntries(CATEGORIES.map(([c]) => [c, tools.filter((t) => t.category === c).length]));
  const sections = CATEGORIES.filter(([c]) => counts[c]).map(([c, label, blurb]) => `<section class="rt-category" id="cat-${c}" data-category-section="${c}" aria-labelledby="h-${c}">
<h3 id="h-${c}">${escapeHtml(label)} <span class="rt-count">${counts[c]}</span></h3><p class="rt-quiet">${escapeHtml(blurb)}</p>
<ul class="rt-grid">${tools.filter((t) => t.category === c).map(toolCard).join('')}</ul></section>`).join('');
  const chips = CATEGORIES.filter(([c]) => counts[c]).map(([c, label]) => `<li><a class="rt-chip" href="#cat-${c}" data-chip="${c}">${escapeHtml(label)}</a></li>`).join('');
  const body = `${intro({ byline: 'River Tools', title: 'Finish the task here.<br> Your files stay with you.',
    lede: `${tools.length} working tools and ${workflows.length} workflows that run in your browser. No account, no upload, no meter. Each tool states what it reads, its limits and how it was tested.`,
    extra: '<p class="rt-facts"><span>Local processing</span><span>Works offline once saved</span><span>Open contracts for agents</span></p>' })}
${dropZone()}
<section class="rt-paper" aria-labelledby="rt-browse-title"><h2 id="rt-browse-title">Browse every tool</h2>
<form class="rt-filter" role="search" action="${base}" id="rt-filter"><label for="rt-q">Filter tools</label>
<div class="rt-filter-row"><input id="rt-q" name="q" type="search" maxlength="120" placeholder="Try “resize”, “csv”, “invoice”, “subtitles”" autocomplete="off">
<select id="rt-view" name="view" aria-label="Show"><option value="">All tools</option><option value="favorites">Favourites</option><option value="recent">Recently used</option></select></div></form>
<ul class="rt-chips" aria-label="Jump to a category">${chips}</ul>
<p id="rt-filter-status" role="status" class="rt-quiet"></p>
${sections}
<p id="rt-empty" class="rt-empty" hidden>No tool matches yet. Try a simpler word, or <a href="/freebies/catalog/">search the verified catalog of free external tools</a>.</p></section>
<section class="rt-paper" aria-labelledby="rt-wf-title"><h2 id="rt-wf-title">Workflows: several tools, one result</h2>
<p>Each workflow is a typed chain of the tools above. River checks every connection before it runs.</p>
<ul class="rt-wf-list">${workflows.map((w) => `<li><a href="${base}workflows/#${escapeAttr(w.id)}">${escapeHtml(w.title)}</a><span class="rt-quiet">${escapeHtml(w.outcome)}</span></li>`).join('')}</ul>
<p><a href="${base}workflows/">Open workflows and build your own</a></p></section>
<section class="rt-paper rt-offline" aria-labelledby="rt-offline-title" data-offline><h2 id="rt-offline-title">Take River Tools offline</h2>
<p>Save the tools, their pages and River’s styles on this device so they keep working without a connection. Only River’s own files are saved, never your files. You can remove the saved copy at any time.</p>
<p class="rt-actions"><button type="button" class="rt-primary" data-offline-save hidden>Save River Tools for offline use</button><button type="button" data-offline-forget hidden>Remove offline copy</button></p>
<p id="rt-offline-status" role="status" class="rt-quiet">Offline saving needs JavaScript and a browser with service workers.</p></section>
<section class="rt-paper rt-agents" aria-labelledby="rt-agent-title"><h2 id="rt-agent-title">For agents and builders</h2>
<p>Every capability is described by a versioned contract: stable ID, input and output types, parameters, permissions, limits and error codes. <a href="${base}manifest.json">Read the tool manifest (JSON)</a>.</p></section>`;
  return shell({ currentPath: base, title: 'River Tools — local, free browser tools', description: `${tools.length} free tools that run in your browser: images, PDF, text, CSV, JSON, subtitles, audio and more. No upload or account.`, body, current: 'tools' });
}

function paramField(tool, p) {
  const id = `p-${p.id}`;
  const help = p.help ? `<small class="rt-help" id="${id}-help">${escapeHtml(p.help)}</small>` : '';
  const describedBy = p.help ? ` aria-describedby="${id}-help"` : '';
  switch (p.kind) {
    case 'bool': return `<div class="rt-field rt-check"><input type="checkbox" id="${id}" name="${escapeAttr(p.id)}"${p.default ? ' checked' : ''}${describedBy}><label for="${id}">${escapeHtml(p.label)}</label>${help}</div>`;
    case 'enum': return `<div class="rt-field"><label for="${id}">${escapeHtml(p.label)}</label><select id="${id}" name="${escapeAttr(p.id)}"${describedBy}>${p.options.map((o) => `<option value="${escapeAttr(o.value)}"${o.value === p.default ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}</select>${help}</div>`;
    case 'int': case 'number': return `<div class="rt-field"><label for="${id}">${escapeHtml(p.label)}</label><input type="number" inputmode="${p.kind === 'int' ? 'numeric' : 'decimal'}" id="${id}" name="${escapeAttr(p.id)}" value="${escapeAttr(p.default)}"${p.min !== undefined ? ` min="${p.min}"` : ''}${p.max !== undefined ? ` max="${p.max}"` : ''} step="${p.step ?? (p.kind === 'int' ? 1 : 'any')}"${describedBy}>${help}</div>`;
    case 'textarea': return `<div class="rt-field rt-wide"><label for="${id}">${escapeHtml(p.label)}</label><textarea id="${id}" name="${escapeAttr(p.id)}" rows="5"${p.maxLength ? ` maxlength="${p.maxLength}"` : ''}${describedBy}>${escapeHtml(p.default || '')}</textarea>${help}</div>`;
    default: return `<div class="rt-field"><label for="${id}">${escapeHtml(p.label)}</label><input type="text" id="${id}" name="${escapeAttr(p.id)}" value="${escapeAttr(p.default ?? '')}"${p.maxLength ? ` maxlength="${p.maxLength}"` : ''}${p.required ? ' required' : ''}${describedBy}>${help}</div>`;
  }
}

function inputField(tool) {
  if (tool.input === 'none') return '<p class="rt-quiet">This tool creates its result from the settings below.</p>';
  if (tool.input === 'text') return `<label for="rt-input">Input text</label><textarea id="rt-input" name="input" rows="8" maxlength="20000000" spellcheck="false"></textarea>
<p class="rt-input-tools"><button type="button" data-action="paste" hidden>Paste</button><label class="rt-linklike" for="rt-input-file">Load a text file</label><input type="file" id="rt-input-file" accept=".txt,.csv,.tsv,.json,.srt,.vtt,.md,.html,.xml,.yaml,.yml,.env,.log,text/*,application/json" class="rt-visually-hidden-input"></p>`;
  const multiple = tool.input.endsWith('[]');
  const accept = tool.accept || ({ image: 'image/*', pdf: 'application/pdf,.pdf', audio: 'audio/*' })[tool.input.replace('[]', '')] || '';
  return `<div class="rt-drop" data-drop><label class="rt-file-button" for="rt-input-file">Choose ${multiple ? 'files' : 'a file'}</label>
<input type="file" id="rt-input-file" class="rt-visually-hidden-input"${multiple ? ' multiple' : ''}${accept ? ` accept="${escapeAttr(accept)}"` : ''}>
<p class="rt-quiet">or drop ${multiple ? 'them' : 'it'} here. ${multiple ? 'Order follows your selection; reorder below.' : 'Choose several to process them one by one.'}</p></div>
<ol id="rt-file-list" class="rt-file-list" aria-label="Selected files"></ol>`;
}

function renderToolPage(tool, manifest) {
  const related = manifest.tools.filter((t) => t.category === tool.category && t.id !== tool.id).slice(0, 8);
  const contract = JSON.stringify(tool, null, 2);
  const live = tool.input === 'text' && tool.deterministic && tool.runtime === 'any';
  const body = `<nav class="rt-crumbs" aria-label="Breadcrumb"><a href="${base}">River Tools</a> <span aria-hidden="true">/</span> <a href="${base}#cat-${escapeAttr(tool.category)}">${escapeHtml(categoryLabel(tool.category))}</a></nav>
<header class="rt-tool-head"><p class="rt-byline">${escapeHtml(typeLabel(tool.input))} → ${escapeHtml(typeLabel(tool.output))}</p><h1>${escapeHtml(tool.title)}</h1><p class="rt-lede">${escapeHtml(tool.summary)}</p>
<p class="rt-facts"><span>No upload</span><span>${tool.deterministic ? 'Same input, same result' : 'Result may vary between browsers or runs'}</span><span>Free, no account</span></p>
<button type="button" class="rt-fav rt-js-only" data-fav="${escapeAttr(tool.id)}" aria-pressed="false">☆ Add to favourites</button></header>
<form class="rt-paper rt-workbench" id="rt-workbench" data-tool="${escapeAttr(tool.id)}" data-module="${escapeAttr(tool.module)}" data-input="${escapeAttr(tool.input)}" data-output="${escapeAttr(tool.output)}" data-runtime="${escapeAttr(tool.runtime)}"${live ? ' data-live' : ''} novalidate>
<h2 class="rt-visually-hidden">Workbench</h2>
<div class="rt-in">${inputField(tool)}</div>
${tool.params.length ? `<fieldset class="rt-params"><legend>Settings</legend><div class="rt-param-grid">${tool.params.map((p) => paramField(tool, p)).join('')}</div></fieldset>` : ''}
<div class="rt-actions"><button type="submit" class="rt-primary" id="rt-run" disabled>${tool.input === 'none' ? 'Generate' : 'Run'}</button>
<button type="button" id="rt-cancel" hidden>Cancel</button>${live ? '<span class="rt-check rt-live"><input type="checkbox" id="rt-live" checked><label for="rt-live">Update as I type</label></span>' : ''}</div>
<div class="rt-progress" id="rt-progress" hidden><progress max="1" value="0"></progress></div>
<p id="rt-status" role="status" aria-live="polite" class="rt-status"><noscript>This tool runs with JavaScript in your browser. Nothing is uploaded.</noscript></p>
<section id="rt-output" class="rt-output" hidden aria-labelledby="rt-output-title"><h2 id="rt-output-title">Result</h2><div id="rt-output-body"></div>
<div class="rt-actions" id="rt-output-actions"></div><div id="rt-next" class="rt-next" hidden></div></section>
</form>
<section class="rt-paper rt-about-tool" aria-labelledby="rt-how-title"><h2 id="rt-how-title">How this tool handles your data</h2>
<ul class="rt-ticks"><li>${escapeHtml(RUNTIME_LABEL[tool.runtime] || RUNTIME_LABEL.any)}. River makes no network request with your input.</li>
${tool.permissions.map((p) => `<li>${escapeHtml(PERMISSION_LABEL[p] || p)}.</li>`).join('')}
<li>Limits: up to ${escapeHtml(formatBytes(tool.limits.maxInputBytes))} input${tool.input.endsWith('[]') ? `, ${tool.limits.maxItems} files` : ''}; stops after ${Math.round(tool.limits.timeoutMs / 1000)} seconds.</li>
<li>Downloads happen only when you choose them. Nothing is stored unless you keep the result in your Canvas.</li>
<li>Evidence: ${escapeHtml(tool.verified)}.</li></ul>
<details><summary>Capability contract (for agents and builders)</summary><pre class="rt-contract"><code>${escapeHtml(contract)}</code></pre></details></section>
${related.length ? `<section class="rt-paper" aria-labelledby="rt-rel-title"><h2 id="rt-rel-title">More ${escapeHtml(categoryLabel(tool.category).toLowerCase())} tools</h2><ul class="rt-grid">${related.map(toolCard).join('')}</ul></section>` : ''}`;
  return shell({ currentPath: pageFor(tool), title: tool.title + ' — free, in your browser', description: tool.summary + ' Runs locally in your browser; nothing is uploaded.', body, current: 'tools',
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebApplication', name: tool.title, description: tool.summary, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any modern browser', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, url: 'https://cyrusalcala.com' + pageFor(tool) } });
}

function describeStep(node, manifest) {
  const byId = new Map(manifest.tools.map((t) => [t.id, t]));
  const out = [];
  const walk = (n) => {
    if (n.tool) { const t = byId.get(n.tool); out.push(`<li><a href="${pageFor(t)}">${escapeHtml(t.title)}</a></li>`); }
    else if (n.seq) n.seq.forEach(walk);
    else if (n.each) { out.push('<li class="rt-step-meta">For each item:</li>'); walk(n.each); }
    else if (n.all) { out.push(`<li class="rt-step-meta">In parallel, ${n.all.length} versions:</li>`); n.all.forEach(walk); }
    else if (n.branch) { out.push('<li class="rt-step-meta">Depending on the input:</li>'); walk(n.branch.then); walk(n.branch.else); }
    else if (n.repeat) { out.push(`<li class="rt-step-meta">Repeat up to ${n.max} times:</li>`); walk(n.repeat); }
    else if (n.verify) out.push('<li class="rt-step-meta">Verify the result</li>');
  };
  walk(node);
  return out.join('');
}

function renderWorkflows(manifest) {
  const body = `${intro({ byline: 'River Flow · Workflows', title: 'Start from the outcome.', art: false,
    lede: 'Pick what you need to finish. River chains its own tools, checks that every step accepts the previous step’s result, and shows each intermediate result before you download anything.' })}
<ul class="rt-wf-cards">${manifest.workflows.map((w) => `<li class="rt-paper rt-wf" id="${escapeAttr(w.id)}" data-workflow="${escapeAttr(w.id)}">
<h2>${escapeHtml(w.title)}</h2><p>${escapeHtml(w.outcome)}</p><p class="rt-byline">${escapeHtml(typeLabel(w.input))} → ${escapeHtml(typeLabel(w.output))}</p>
<ol class="rt-steps">${describeStep(w.pipeline, manifest)}</ol>
<div class="rt-wf-run" data-run-slot></div><button type="button" class="rt-primary" data-open-workflow="${escapeAttr(w.id)}" hidden>Use this workflow</button></li>`).join('')}</ul>
<section class="rt-paper" id="build" aria-labelledby="rt-builder-title"><h2 id="rt-builder-title">Build your own workflow</h2>
<p>Choose what you start with, then add steps. Only tools that accept the current result are offered, so every saved workflow is valid. Saved workflows stay in this browser and travel in your <a href="${base}canvas/#passport">Passport</a>.</p>
<div id="rt-builder" class="rt-builder"><noscript><p>The builder needs JavaScript.</p></noscript></div></section>`;
  return shell({ currentPath: base + 'workflows/', title: 'River workflows — chain free local tools', description: 'Outcome-first workflows that chain River’s local browser tools with typed, checked steps. No upload, no account.', body, current: 'workflows' });
}

function renderCanvas() {
  const body = `${intro({ byline: 'River Canvas', title: 'Your local project tray.', art: false,
    lede: 'Results you choose to keep wait here, in this browser only, so you can continue later or send them into another tool. Nothing leaves this device.' })}
<section class="rt-paper" aria-labelledby="rt-tray-title"><h2 id="rt-tray-title">Kept results</h2>
<p id="rt-storage" class="rt-quiet" role="status">Storage information appears here.</p>
<ul id="rt-tray" class="rt-tray"></ul><p id="rt-tray-empty" class="rt-empty">Nothing kept yet. After running any tool, choose <strong>Keep in Canvas</strong>.</p>
<div class="rt-actions"><button type="button" id="rt-tray-clear" hidden>Remove everything from Canvas</button></div>
<noscript><p>Canvas uses your browser’s local storage and needs JavaScript.</p></noscript></section>
<section class="rt-paper" id="passport" aria-labelledby="rt-pass-title"><h2 id="rt-pass-title">River Passport</h2>
<p>Move your favourites, saved workflows and settings to another browser or keep a backup. A Passport is a readable JSON file with a version number. Kept files are excluded unless you include them.</p>
<div class="rt-pass-grid"><div><h3>Export</h3><div class="rt-check"><input type="checkbox" id="rt-pass-files"><label for="rt-pass-files">Include kept Canvas files</label></div>
<p id="rt-pass-size" class="rt-quiet"></p><button type="button" class="rt-primary" id="rt-pass-export">Download Passport</button></div>
<div><h3>Import</h3><label class="rt-file-button" for="rt-pass-import">Choose a Passport file</label><input type="file" id="rt-pass-import" accept=".json,application/json" class="rt-visually-hidden-input">
<div id="rt-pass-preview" hidden></div></div></div>
<p id="rt-pass-status" role="status" class="rt-status"></p></section>`;
  return shell({ currentPath: base + 'canvas/', title: 'River Canvas and Passport', description: 'Keep results locally between tools and move your River workspace with a portable Passport file.', body, current: 'canvas' });
}

function formatBytes(n) {
  const u = ['bytes', 'KiB', 'MiB', 'GiB']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return (i ? (Number.isInteger(v) ? v : v.toFixed(1)) : v) + ' ' + u[i];
}

function buildToolPages() {
  const manifest = loadManifest();
  return [renderIndex(manifest), renderWorkflows(manifest), renderCanvas(), ...manifest.tools.map((t) => renderToolPage(t, manifest))];
}

module.exports = { buildToolPages, loadManifest, CATEGORIES, base, subnav, paletteHtml, shell, intro };
