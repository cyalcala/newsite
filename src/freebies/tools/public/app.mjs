// River Tools page enhancement. Loaded lazily by tools.js; each page wires only what it has.
import { runTool, remoteLookup, loadManifest, prefs, canvas, download, readFiles } from './runtime.mjs';
import { sniff, isSubtype, formatBytes, conforms } from './engine/core.mjs';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const BASE = document.querySelector('.river-tools')?.dataset.toolsBase || '/freebies/tools/';
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
};
const pageFor = (t) => BASE + t.slug + '/';

// ---------------------------------------------------------------- palette (every page)
function initPalette() {
  const dialog = $('#rt-palette');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const input = $('#rt-palette-input'), list = $('#rt-palette-list'), count = $('#rt-palette-count');
  let entries = [], active = 0, shown = [];
  const pages = [
    ['River home', '/freebies/', 'catalog freebies home'], ['Verified catalog', '/freebies/catalog/', 'external free resources search'], ['Workflows', BASE + 'workflows/', 'flow chain recipe'],
    ['Canvas', BASE + 'canvas/', 'tray kept files project'], ['Passport', BASE + 'canvas/#passport', 'export import backup bundle'], ['Compass', '/freebies/compass/', 'rank compare choose resources'],
    ['Signal', '/freebies/signal/', 'changes updates stale verified'], ['Photo packet (A4 PDF)', '/freebies/flow/', 'photos pdf submission receipts'], ['Field Kit (offline)', '/freebies/toolkit/', 'pocket offline phone'],
  ].map(([title, href, terms]) => ({ title, href, kind: 'Page', terms: (title + ' ' + terms).toLowerCase() }));
  const render = () => {
    const q = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    shown = entries.filter((e) => q.every((w) => e.terms.includes(w))).slice(0, 12);
    active = Math.min(active, Math.max(0, shown.length - 1));
    list.replaceChildren(...shown.map((e, i) => h('li', { role: 'option', id: 'rt-opt-' + i, 'aria-selected': String(i === active) },
      h('a', { href: e.href, tabindex: '-1' }, h('span', { text: e.title }), h('small', { text: e.kind })))));
    input.setAttribute('aria-activedescendant', shown.length ? 'rt-opt-' + active : '');
    count.textContent = shown.length ? `${shown.length} match${shown.length === 1 ? '' : 'es'}` : 'No matches';
  };
  const open = async () => {
    if (!entries.length) {
      entries = pages;
      try {
        const m = await loadManifest();
        entries = [...m.tools.map((t) => ({ title: t.title, href: pageFor(t), kind: t.category, terms: [t.title, t.summary, t.category, t.input, ...(t.tags || [])].join(' ').toLowerCase() })),
          ...m.workflows.map((w) => ({ title: w.title, href: BASE + 'workflows/#' + w.id, kind: 'Workflow', terms: (w.title + ' ' + w.outcome + ' workflow').toLowerCase() })), ...pages];
      } catch { /* offline without manifest: pages only */ }
    }
    input.value = ''; active = 0; render(); dialog.showModal(); input.focus();
  };
  $$('[data-palette]').forEach((b) => { b.hidden = false; b.classList.remove('rt-js-only'); b.addEventListener('click', open); });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing && !dialog.open)) { e.preventDefault(); open(); }
  });
  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, shown.length - 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); render(); }
    else if (e.key === 'Enter' && shown[active]) { e.preventDefault(); location.href = shown[active].href; }
  });
}

// ---------------------------------------------------------------- index page
function initIndex() {
  const form = $('#rt-filter');
  if (!form) return;
  const q = $('#rt-q'), view = $('#rt-view'), status = $('#rt-filter-status'), empty = $('#rt-empty');
  const cards = $$('.rt-card'), sections = $$('[data-category-section]');
  const params = new URLSearchParams(location.search);
  q.value = params.get('q')?.slice(0, 120) || '';
  view.value = ['favorites', 'recent'].includes(params.get('view')) ? params.get('view') : '';
  const apply = () => {
    const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const p = prefs.read();
    const allowed = view.value === 'favorites' ? new Set(p.favorites) : view.value === 'recent' ? new Set(p.recent) : null;
    let n = 0;
    for (const c of cards) { const show = words.every((w) => c.dataset.terms.includes(w)) && (!allowed || allowed.has(c.dataset.id)); c.hidden = !show; if (show) n++; }
    for (const s of sections) s.hidden = !$$('.rt-card', s).some((c) => !c.hidden);
    empty.hidden = n > 0;
    status.textContent = words.length || allowed ? `${n} of ${cards.length} tools shown` : '';
    if (view.value && allowed && !allowed.size) { empty.hidden = false; empty.textContent = view.value === 'favorites' ? 'No favourites yet. Open a tool and choose “Add to favourites”.' : 'Nothing used yet in this browser.'; }
    const next = new URLSearchParams();
    if (q.value.trim()) next.set('q', q.value.trim());
    if (view.value) next.set('view', view.value);
    history.replaceState(null, '', location.pathname + (next.size ? '?' + next : '') + location.hash);
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); apply(); });
  q.addEventListener('input', apply);
  view.addEventListener('change', apply);
  apply();
  initDetector();
}

const TEXT_HINTS = [
  [(s) => /^\s*[[{]/.test(s) && safeJson(s), ['json'], 'JSON'],
  [(s) => /^WEBVTT/.test(s) || /^\d+\s*\r?\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s+-->/m.test(s), ['subtitles'], 'subtitles'],
  [(s) => { const l = s.trim().split(/\r?\n/).slice(0, 5); return l.length > 1 && l.every((x) => (x.match(/[,;\t]/g) || []).length >= 1); }, ['spreadsheet'], 'a table (CSV/TSV)'],
  [(s) => /^\s*https?:\/\/\S+\s*$/.test(s), ['developer', 'marketing'], 'a link'],
  [(s) => /^\s*<[a-z!]/i.test(s), ['text', 'json'], 'markup'],
  [(s) => /^ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\./.test(s.trim()), ['encode'], 'a token'],
];
function safeJson(s) { try { JSON.parse(s); return true; } catch { return false; } }

function initDetector() {
  const drop = $('#rt-drop'), picker = $('#rt-any-file'), paste = $('#rt-paste'), box = $('#rt-suggest'), list = $('#rt-suggest-list'), status = $('#rt-suggest-status');
  if (!drop) return;
  let pending = null;
  const suggest = async (value, label) => {
    const m = await loadManifest().catch(() => null);
    if (!m) { box.hidden = false; status.textContent = 'Suggestions need the tool list, which could not load. Browse the tools below instead.'; return; }
    let type, cats = [], what;
    if (typeof value === 'string') {
      type = 'text';
      const hit = TEXT_HINTS.find(([test]) => test(value));
      cats = hit ? hit[1] : ['text']; what = hit ? hit[2] : 'text';
    } else {
      const kinds = value.map((f) => sniff(f.bytes));
      const base = kinds.every((k) => k.type === kinds[0].type) ? kinds[0].type : 'file';
      if (base === 'text') {
        // A text file: offer text tools on its contents.
        const text = new TextDecoder().decode(value[0].bytes);
        return suggest(text, value[0].name);
      }
      type = value.length > 1 ? base + '[]' : base;
      what = value.length > 1 ? `${value.length} ${base === 'file' ? 'files' : base + ' files'}` : `${kinds[0].mime.replace('application/', '').toUpperCase()} file`;
    }
    const fits = m.tools.filter((t) => t.input !== 'none' && (isSubtype(type, t.input) || (type.endsWith('[]') && isSubtype(type.slice(0, -2), t.input))));
    const score = (t) => (cats.includes(t.category) ? 0 : 1) + (t.input === type ? 0 : 0.5) + (t.input === 'file' ? 1 : 0);
    fits.sort((a, b) => score(a) - score(b) || a.title.localeCompare(b.title));
    const wfs = m.workflows.filter((w) => isSubtype(type, w.input));
    pending = value;
    box.hidden = false;
    status.textContent = fits.length ? `Detected ${what}${label ? ` (${label})` : ''}. ${fits.length} tools and ${wfs.length} workflows fit.` : `Detected ${what}. No native tool accepts it yet; try the verified catalog.`;
    list.replaceChildren(...wfs.slice(0, 3).map((w) => h('li', { class: 'rt-suggest-wf' }, h('a', { href: BASE + 'workflows/#' + w.id, 'data-handoff': '', text: w.title }), h('small', { text: 'Workflow · ' + w.outcome }))),
      ...fits.slice(0, 15).map((t) => h('li', {}, h('a', { href: pageFor(t), 'data-handoff': '', text: t.title }), h('small', { text: t.summary }))));
  };
  list.addEventListener('click', async (e) => {
    const a = e.target.closest('a[data-handoff]');
    if (!a || pending == null) return;
    e.preventDefault();
    try {
      const ids = [];
      for (const v of (typeof pending === 'string' ? [pending] : pending)) ids.push(await canvas.put(v, { handoff: true, origin: 'start' }));
      location.href = a.pathname + '?canvas=' + ids.join(',') + a.hash;
    } catch (err) {
      status.textContent = (err.message || 'Could not hand the input over.') + ' Opening the tool — choose the file again there.';
      setTimeout(() => { location.href = a.href; }, 1200);
    }
  });
  picker.addEventListener('change', async () => { if (picker.files.length) suggest(await readFiles(picker.files)); });
  wireDrop(drop, async (files) => suggest(await readFiles(files)));
  let t;
  paste.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { if (paste.value.trim()) suggest(paste.value); else box.hidden = true; }, 250); });
}

function wireDrop(zone, onFiles) {
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.dataset.over = ''; });
  zone.addEventListener('dragleave', () => delete zone.dataset.over);
  zone.addEventListener('drop', (e) => { e.preventDefault(); delete zone.dataset.over; if (e.dataTransfer?.files?.length) onFiles(e.dataTransfer.files); });
}

// ---------------------------------------------------------------- tool page
function readParams(form, desc) {
  const out = {};
  for (const p of desc.params) {
    const el = form.elements.namedItem(p.id);
    if (!el) continue;
    out[p.id] = p.kind === 'bool' ? el.checked : el.value;
  }
  return out;
}

const extFor = (text, desc) => {
  if (/^WEBVTT/.test(text)) return 'vtt';
  if (/^\d+\r?\n\d{2}:\d{2}:\d{2},\d{3} --> /.test(text)) return 'srt';
  if (/^\s*[[{]/.test(text) && safeJson(text)) return 'json';
  if (/csv|spreadsheet/.test(desc.id + desc.category) && /[,\t]/.test(text.split('\n')[0] || '')) return text.includes('\t') && !text.includes(',') ? 'tsv' : 'csv';
  if (/html/.test(desc.id) && /^\s*</.test(text)) return 'html';
  if (/markdown|\.md/.test(desc.id)) return 'md';
  return 'txt';
};

function previewNode(value) {
  if (!value.mime?.startsWith('image/') || value.bytes.byteLength > 12 * 1024 * 1024) return null;
  const img = h('img', { alt: 'Preview of ' + value.name, loading: 'lazy', decoding: 'async' });
  const reader = new FileReader();
  reader.onload = () => { img.src = reader.result; };
  reader.readAsDataURL(new Blob([value.bytes], { type: value.mime }));
  return h('div', { class: 'rt-preview' }, img);
}

/** Render a tool/workflow result with copy, download, keep and send-to actions. */
export function renderOutput(container, actions, value, desc, { manifest, status } = {}) {
  container.replaceChildren(); actions.replaceChildren();
  const items = Array.isArray(value) ? value : [value];
  const say = (msg) => { if (status) status.textContent = msg; };
  items.forEach((v, i) => {
    const label = items.length > 1 ? `Result ${i + 1} of ${items.length}` : 'Result';
    if (typeof v === 'string') {
      const id = 'rt-out-' + Math.random().toString(36).slice(2, 8);
      const area = h('textarea', { id, class: 'rt-out-text', readonly: true, rows: Math.min(18, Math.max(4, v.split('\n').length + 1)), spellcheck: 'false' });
      area.value = v;
      const name = `river-${desc.slug || 'result'}${items.length > 1 ? '-' + (i + 1) : ''}.${extFor(v, desc)}`;
      container.append(h('div', { class: 'rt-out-item' }, h('label', { for: id, text: `${label} · ${v.length.toLocaleString()} characters` }), area,
        h('div', { class: 'rt-actions' },
          h('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(v); say('Copied to the clipboard.'); } catch { area.select(); say('Press Ctrl+C (⌘C) to copy the selected text.'); } } }, 'Copy'),
          h('button', { type: 'button', onclick: () => { download(v, name); say('Download started: ' + name); } }, 'Download ' + name.split('.').pop().toUpperCase()),
          keepButton(v, desc, say))));
    } else {
      container.append(h('div', { class: 'rt-out-item rt-out-file' }, previewNode(v),
        h('p', {}, h('strong', { text: v.name }), ' · ', formatBytes(v.bytes.byteLength), ' · ', v.mime),
        h('div', { class: 'rt-actions' }, h('button', { type: 'button', class: 'rt-primary', onclick: () => { download(v); say('Download started: ' + v.name); } }, 'Download'), keepButton(v, desc, say))));
    }
  });
  const files = items.filter((v) => typeof v !== 'string');
  if (files.length > 1) {
    actions.append(h('button', { type: 'button', class: 'rt-primary', onclick: async () => {
      say('Packing a ZIP on this device…');
      const r = await runTool(manifest.tools.find((t) => t.id === 'archive.create-zip') || {}, files, {}, {});
      if (r.ok) { download(r.value); say('Download started: ' + r.value.name); } else say(r.error.message);
    } }, `Download all ${files.length} as ZIP`));
  }
  if (manifest && items.length === 1) renderNext(container.parentElement.querySelector('.rt-next') || h('div'), value, desc, manifest, say);
}

function keepButton(v, desc, say) {
  return h('button', { type: 'button', onclick: async (e) => {
    try { await canvas.put(v, { origin: desc.id || desc.slug || '' }); e.target.disabled = true; e.target.textContent = 'Kept in Canvas'; say('Kept in your Canvas on this device.'); }
    catch (err) { say(err.message || 'Could not keep this result.'); }
  } }, 'Keep in Canvas');
}

function typeOf(v) { if (typeof v === 'string') return 'text'; const s = sniff(v.bytes).type; return s === 'text' ? 'file' : s; }

function renderNext(slot, value, desc, manifest, say) {
  const type = typeOf(value);
  const next = manifest.tools.filter((t) => t.id !== desc.id && t.input !== 'none' && isSubtype(type, t.input));
  const same = next.filter((t) => t.category === desc.category), other = next.filter((t) => t.category !== desc.category);
  const pick = [...same.slice(0, 5), ...other.slice(0, 4)];
  if (!pick.length) { slot.hidden = true; return; }
  slot.hidden = false;
  slot.replaceChildren(h('h3', { text: 'Continue with this result' }), h('ul', { class: 'rt-next-list' }, ...pick.map((t) => h('li', {}, h('a', { href: pageFor(t), onclick: async (e) => {
    e.preventDefault();
    try { const id = await canvas.put(value, { handoff: true, origin: desc.id }); location.href = pageFor(t) + '?canvas=' + id; }
    catch (err) { say((err.message || 'Could not pass the result on.') + ' Download it and open the next tool instead.'); }
  } }, t.title)))));
}

async function initToolPage() {
  const form = $('#rt-workbench');
  if (!form) return;
  const run = $('#rt-run'), cancel = $('#rt-cancel'), status = $('#rt-status'), progress = $('#rt-progress'), out = $('#rt-output');
  let manifest;
  try { manifest = await loadManifest(); } catch { status.textContent = 'The tool could not load. Check your connection once, or save River Tools for offline use.'; return; }
  const desc = manifest.tools.find((t) => t.id === form.dataset.tool);
  if (!desc) { status.textContent = 'This tool is not available in this version.'; return; }
  const textInput = $('#rt-input'), fileInput = $('#rt-input-file'), fileList = $('#rt-file-list');
  let files = [];
  let job = null;

  // Favourites
  const fav = $('[data-fav]');
  if (fav) {
    const sync = () => { const on = prefs.read().favorites.includes(desc.id); fav.setAttribute('aria-pressed', String(on)); fav.textContent = on ? '★ In favourites' : '☆ Add to favourites'; };
    fav.hidden = false; fav.classList.remove('rt-js-only'); sync();
    fav.addEventListener('click', () => { prefs.update((p) => { p.favorites = p.favorites.includes(desc.id) ? p.favorites.filter((x) => x !== desc.id) : [desc.id, ...p.favorites]; }); sync(); });
  }

  const renderFiles = () => {
    if (!fileList) return;
    fileList.replaceChildren(...files.map((f, i) => h('li', {}, h('span', { class: 'rt-file-name', text: f.name }), h('small', { text: ` ${formatBytes(f.bytes.byteLength)} · ${sniff(f.bytes).mime}` }),
      h('span', { class: 'rt-file-ops' },
        files.length > 1 && i > 0 ? h('button', { type: 'button', 'aria-label': `Move ${f.name} up`, onclick: () => { [files[i - 1], files[i]] = [files[i], files[i - 1]]; renderFiles(); } }, '↑') : null,
        files.length > 1 && i < files.length - 1 ? h('button', { type: 'button', 'aria-label': `Move ${f.name} down`, onclick: () => { [files[i + 1], files[i]] = [files[i], files[i + 1]]; renderFiles(); } }, '↓') : null,
        h('button', { type: 'button', 'aria-label': `Remove ${f.name}`, onclick: () => { files.splice(i, 1); renderFiles(); } }, 'Remove')))));
    updateReady();
  };
  const updateReady = () => {
    run.disabled = !!job || (desc.input === 'text' ? false : desc.input === 'none' ? false : files.length === 0);
  };
  const addFiles = async (list) => {
    const read = await readFiles(list);
    if (desc.input === 'text') { textInput.value = new TextDecoder().decode(read[0].bytes); textInput.dispatchEvent(new Event('input')); return; }
    files = desc.input.endsWith('[]') ? [...files, ...read] : [...files, ...read];
    renderFiles();
    status.textContent = `${files.length} file${files.length === 1 ? '' : 's'} ready.`;
  };
  fileInput?.addEventListener('change', () => { if (fileInput.files.length) addFiles(fileInput.files); fileInput.value = ''; });
  if (fileInput?.files?.length) { addFiles(fileInput.files); fileInput.value = ''; }
  $$('[data-drop]', form).forEach((z) => wireDrop(z, addFiles));
  if (textInput) wireDrop(textInput, addFiles);
  const pasteBtn = $('[data-action="paste"]', form);
  if (pasteBtn && navigator.clipboard?.readText) { pasteBtn.hidden = false; pasteBtn.addEventListener('click', async () => { try { textInput.value = await navigator.clipboard.readText(); textInput.dispatchEvent(new Event('input')); } catch { status.textContent = 'Clipboard access was blocked. Paste with Ctrl+V (⌘V).'; } }); }

  // Handoff from Canvas / another tool / start box
  const handoff = new URLSearchParams(location.search).get('canvas');
  if (handoff) {
    try {
      for (const id of handoff.split(',').slice(0, 50)) {
        const v = await canvas.load(id);
        if (v == null) continue;
        if (typeof v === 'string') { if (textInput) textInput.value = v; }
        else if (desc.input === 'text') textInput.value = new TextDecoder().decode(v.bytes);
        else files.push(v);
      }
      renderFiles();
      status.textContent = 'Input carried over on this device.';
      history.replaceState(null, '', location.pathname);
    } catch { status.textContent = 'The previous result could not be carried over. Choose the input again.'; }
  }
  canvas.sweepHandoffs().catch(() => {});

  const execute = async () => {
    job?.abort();
    const controller = new AbortController();
    job = controller;
    updateReady();
    const params = readParams(form, desc);
    const single = !desc.input.endsWith('[]') && desc.input !== 'text' && desc.input !== 'none';
    const inputs = desc.input === 'text' ? [textInput.value] : desc.input === 'none' ? [undefined] : single ? files : [files];
    cancel.hidden = false; progress.hidden = inputs.length < 2 && desc.input === 'text'; $('progress', progress).value = 0;
    status.textContent = inputs.length > 1 ? `Working on ${inputs.length} files on this device…` : 'Working on this device…';
    const t0 = performance.now();
    const results = [];
    for (const [i, input] of inputs.entries()) {
      if (single && !conforms(input, desc.input)) { results.push({ ok: false, error: { code: 'INPUT', message: `${input.name}: not a supported ${desc.input} file.` } }); continue; }
      const r = await runTool(desc, input, params, { signal: controller.signal, onProgress: (p) => { $('progress', progress).value = (i + p) / inputs.length; } });
      results.push(r);
      $('progress', progress).value = (i + 1) / inputs.length;
      if (controller.signal.aborted) break;
    }
    if (job !== controller) return; // superseded by a newer run
    job = null; cancel.hidden = true; progress.hidden = true; updateReady();
    const good = results.filter((r) => r.ok).map((r) => r.value);
    const bad = results.filter((r) => !r.ok);
    if (!good.length) { status.textContent = bad[0]?.error.message || 'Nothing to show.'; out.hidden = true; return; }
    const value = good.length === 1 ? good[0] : good.flat();
    out.hidden = false;
    renderOutput($('#rt-output-body'), $('#rt-output-actions'), value, desc, { manifest, status });
    const ms = Math.round(performance.now() - t0);
    status.textContent = `Done in ${ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s'} on this device.` + (bad.length ? ` ${bad.length} item${bad.length === 1 ? '' : 's'} failed: ${bad[0].error.message}` : '');
    prefs.update((p) => { p.recent = [desc.id, ...p.recent.filter((x) => x !== desc.id)]; });
  };

  form.addEventListener('submit', (e) => { e.preventDefault(); execute(); });
  cancel.addEventListener('click', () => { job?.abort(); job = null; cancel.hidden = true; progress.hidden = true; status.textContent = 'Cancelled. Nothing was saved.'; updateReady(); });
  if (form.hasAttribute('data-live') && textInput) {
    let timer;
    const live = $('#rt-live');
    const maybe = () => { clearTimeout(timer); if (live?.checked && textInput.value && textInput.value.length < 200_000) timer = setTimeout(execute, 220); };
    textInput.addEventListener('input', maybe);
    form.addEventListener('change', (e) => { if (e.target !== textInput && e.target.id !== 'rt-input-file') maybe(); });
    if (textInput.value) maybe();
  }
  updateReady();
}

// ---------------------------------------------------------------- workflows
const START_TYPES = [['text', 'Text'], ['image', 'An image'], ['image[]', 'Several images'], ['pdf', 'A PDF'], ['pdf[]', 'Several PDFs'], ['audio', 'Audio'], ['file', 'Any file'], ['file[]', 'Several files'], ['none', 'Nothing (generate)']];

function inputFor(type, idPrefix) {
  if (type === 'none') return { el: h('p', { class: 'rt-quiet', text: 'No input needed.' }), get: async () => undefined };
  if (type === 'text') { const ta = h('textarea', { id: idPrefix + '-in', rows: 6, maxlength: 20000000 }); return { el: h('div', {}, h('label', { for: ta.id, text: 'Input text' }), ta), get: async () => ta.value, set: (v) => { ta.value = v; } }; }
  const multi = type.endsWith('[]');
  const fi = h('input', { type: 'file', id: idPrefix + '-in', multiple: multi });
  let preset = null;
  return { el: h('div', {}, h('label', { for: fi.id, text: multi ? 'Choose files' : 'Choose a file' }), fi), get: async () => { const f = preset || await readFiles(fi.files); return multi ? f : f[0]; }, set: (v) => { preset = Array.isArray(v) ? v : [v]; } };
}

async function runPipelineUI(slot, w, manifest, presetInput) {
  const { run: runPipeline } = await import('./engine/compose.mjs');
  slot.replaceChildren();
  const id = 'wf-' + w.id;
  const input = inputFor(w.input, id);
  if (presetInput !== undefined && input.set) input.set(presetInput);
  const status = h('p', { role: 'status', class: 'rt-status' });
  const steps = h('ol', { class: 'rt-step-log' });
  const outBody = h('div'), outActions = h('div', { class: 'rt-actions' }), next = h('div', { class: 'rt-next', hidden: true });
  const runBtn = h('button', { type: 'button', class: 'rt-primary', text: 'Run workflow' });
  const cancelBtn = h('button', { type: 'button', hidden: true, text: 'Cancel' });
  let controller = null;
  runBtn.addEventListener('click', async () => {
    controller?.abort();
    controller = new AbortController();
    const value = await input.get();
    if (w.input !== 'none' && (value == null || (Array.isArray(value) && !value.length))) { status.textContent = 'Add an input first.'; return; }
    runBtn.disabled = true; cancelBtn.hidden = false; steps.replaceChildren(); outBody.replaceChildren(); outActions.replaceChildren();
    status.textContent = 'Running on this device…';
    const t0 = performance.now();
    const byId = new Map(manifest.tools.map((t) => [t.id, t]));
    const result = await runPipeline(w.pipeline, value, { lookup: remoteLookup(manifest, { signal: controller.signal }), inType: w.input, signal: controller.signal,
      onStep: (e) => { if (e.state === 'done') steps.append(h('li', { text: `✓ ${byId.get(e.tool)?.title || e.tool}` })); } });
    runBtn.disabled = false; cancelBtn.hidden = true;
    if (!result.ok) { status.textContent = `Stopped: ${result.error.message}`; return; }
    status.textContent = `Done in ${Math.round(performance.now() - t0)} ms · ${result.trace.length} steps, all on this device.`;
    renderOutput(outBody, outActions, result.value, { id: 'workflow.' + w.id, slug: w.id, category: w.category || '' }, { manifest, status });
  });
  cancelBtn.addEventListener('click', () => { controller?.abort(); status.textContent = 'Cancelled. Nothing was saved.'; cancelBtn.hidden = true; runBtn.disabled = false; });
  slot.append(input.el, h('div', { class: 'rt-actions' }, runBtn, cancelBtn), status, steps, h('div', { class: 'rt-output' }, outBody, outActions, next));
}

async function initWorkflows() {
  const builder = $('#rt-builder');
  if (!builder) return;
  const manifest = await loadManifest().catch(() => null);
  if (!manifest) { builder.textContent = 'Workflows need the tool list, which could not load.'; return; }
  const handoff = new URLSearchParams(location.search).get('canvas');
  let carried;
  if (handoff) {
    try { const vals = []; for (const id of handoff.split(',').slice(0, 50)) { const v = await canvas.load(id); if (v != null) vals.push(v); } carried = vals.length === 1 ? vals[0] : vals; history.replaceState(null, '', location.pathname + location.hash); } catch { /* ignore */ }
  }
  for (const card of $$('[data-workflow]')) {
    const w = manifest.workflows.find((x) => x.id === card.dataset.workflow);
    const btn = $('[data-open-workflow]', card);
    btn.hidden = false;
    btn.addEventListener('click', () => { btn.hidden = true; runPipelineUI($('[data-run-slot]', card), w, manifest, location.hash === '#' + w.id ? carried : undefined); });
    if (location.hash === '#' + w.id && carried !== undefined) btn.click();
  }
  renderBuilder(builder, manifest);
}

function renderBuilder(root, manifest) {
  const state = { input: 'text', steps: [] };
  const byId = new Map(manifest.tools.map((t) => [t.id, t]));
  const typeAfter = () => state.steps.reduce((t, s) => { const tool = byId.get(s.tool); return s.each ? tool.output + '[]' : tool.output; }, state.input);
  const startSel = h('select', { id: 'rt-b-start' }, ...START_TYPES.map(([v, l]) => h('option', { value: v, text: l })));
  const stepList = h('ol', { class: 'rt-steps' });
  const addSel = h('select', { id: 'rt-b-add' });
  const typeNote = h('p', { class: 'rt-quiet', role: 'status' });
  const name = h('input', { id: 'rt-b-name', type: 'text', maxlength: 80, placeholder: 'My workflow' });
  const saved = h('ul', { class: 'rt-wf-list' });
  const runSlot = h('div');
  const options = () => {
    const t = typeAfter();
    const direct = manifest.tools.filter((x) => (x.input === 'none' ? t === 'none' : isSubtype(t, x.input)));
    const mapped = t.endsWith('[]') ? manifest.tools.filter((x) => x.input !== 'none' && !x.input.endsWith('[]') && !x.output.endsWith('[]') && isSubtype(t.slice(0, -2), x.input)) : [];
    addSel.replaceChildren(h('option', { value: '', text: direct.length + mapped.length ? 'Choose a step…' : 'No tool accepts this result' }),
      ...direct.map((x) => h('option', { value: x.id, text: `${x.title} (${x.category})` })),
      ...mapped.map((x) => h('option', { value: 'each:' + x.id, text: `For each item: ${x.title}` })));
    typeNote.textContent = `Current result: ${t}. ${state.steps.length} step${state.steps.length === 1 ? '' : 's'}.`;
    stepList.replaceChildren(...state.steps.map((s, i) => h('li', {}, (s.each ? 'For each: ' : '') + byId.get(s.tool).title, ' ', h('button', { type: 'button', 'aria-label': `Remove step ${i + 1}`, onclick: () => { state.steps.splice(i); options(); } }, 'Remove from here'))));
  };
  const pipeline = () => ({ seq: state.steps.map((s) => (s.each ? { each: { tool: s.tool } } : { tool: s.tool })) });
  startSel.addEventListener('change', () => { state.input = startSel.value; state.steps = []; options(); });
  addSel.addEventListener('change', () => { if (!addSel.value) return; const each = addSel.value.startsWith('each:'); state.steps.push({ tool: addSel.value.replace('each:', ''), each }); options(); addSel.focus(); });
  const renderSaved = () => {
    const list = prefs.read().workflows;
    saved.replaceChildren(...list.map((w) => h('li', {}, h('strong', { text: w.title }), h('span', { class: 'rt-quiet', text: ` ${w.input} · ${JSON.stringify(w.pipeline).match(/"tool"/g)?.length || 0} steps ` }),
      h('button', { type: 'button', onclick: () => runPipelineUI(runSlot, { ...w, category: 'custom' }, manifest) }, 'Run'),
      h('button', { type: 'button', onclick: () => { prefs.update((p) => { p.workflows = p.workflows.filter((x) => x.id !== w.id); }); renderSaved(); } }, 'Delete'))));
    if (!list.length) saved.append(h('li', { class: 'rt-quiet', text: 'No saved workflows yet.' }));
  };
  const saveBtn = h('button', { type: 'button', class: 'rt-primary', onclick: async () => {
    if (!state.steps.length) { typeNote.textContent = 'Add at least one step.'; return; }
    const { typecheck: tc } = await import('./engine/compose.mjs');
    const check = tc(pipeline(), state.input, (id) => byId.get(id));
    if (!check.ok) { typeNote.textContent = check.error.message; return; }
    const w = { id: 'my-' + Date.now().toString(36), title: name.value.trim() || 'My workflow', input: state.input, pipeline: pipeline(), created: new Date().toISOString() };
    prefs.update((p) => { p.workflows = [w, ...p.workflows]; });
    typeNote.textContent = `Saved “${w.title}”. It produces ${check.type}.`;
    renderSaved();
  } }, 'Save workflow');
  const tryBtn = h('button', { type: 'button', onclick: () => { if (state.steps.length) runPipelineUI(runSlot, { id: 'draft', title: 'Draft', input: state.input, pipeline: pipeline(), category: 'custom' }, manifest); } }, 'Try it now');
  root.replaceChildren(h('div', { class: 'rt-param-grid' }, h('div', { class: 'rt-field' }, h('label', { for: 'rt-b-start', text: 'I start with' }), startSel), h('div', { class: 'rt-field' }, h('label', { for: 'rt-b-add', text: 'Add a step' }), addSel), h('div', { class: 'rt-field' }, h('label', { for: 'rt-b-name', text: 'Name' }), name)),
    typeNote, stepList, h('div', { class: 'rt-actions' }, saveBtn, tryBtn), runSlot, h('h3', { text: 'Saved in this browser' }), saved);
  options(); renderSaved();
}

// ---------------------------------------------------------------- canvas & passport
async function initCanvas() {
  const tray = $('#rt-tray');
  if (!tray) return;
  const empty = $('#rt-tray-empty'), storage = $('#rt-storage'), clear = $('#rt-tray-clear');
  const manifest = await loadManifest().catch(() => ({ tools: [] }));
  const refresh = async () => {
    let items = [];
    try { items = await canvas.list(); } catch (e) { storage.textContent = e.message; return; }
    const used = items.reduce((n, i) => n + i.size, 0);
    let quota = '';
    try { const est = await navigator.storage?.estimate?.(); if (est?.quota) quota = ` Browser allows about ${formatBytes(est.quota)} for this site.`; } catch { /* optional */ }
    storage.textContent = `${items.length} kept item${items.length === 1 ? '' : 's'} using ${formatBytes(used)} of River’s 512 MiB Canvas limit.${quota}`;
    empty.hidden = items.length > 0; clear.hidden = !items.length;
    tray.replaceChildren(...items.map((it) => {
      const type = it.kind === 'text' ? 'text' : (it.mime.startsWith('image/') ? 'image' : it.mime === 'application/pdf' ? 'pdf' : it.mime.startsWith('audio/') ? 'audio' : 'file');
      const fits = manifest.tools.filter((t) => t.input !== 'none' && isSubtype(type, t.input)).slice(0, 40);
      const sel = h('select', { 'aria-label': `Open ${it.name} in a tool` }, h('option', { value: '', text: 'Open in a tool…' }), ...fits.map((t) => h('option', { value: t.slug, text: t.title })));
      sel.addEventListener('change', async () => { if (!sel.value) return; const v = await canvas.load(it.id); const id = await canvas.put(v, { handoff: true, origin: 'canvas' }); location.href = BASE + sel.value + '/?canvas=' + id; });
      return h('li', { class: 'rt-tray-item' }, h('div', {}, h('strong', { text: it.name }), h('small', { text: ` ${formatBytes(it.size)} · ${it.mime} · kept ${new Date(it.created).toLocaleString()}${it.origin ? ' · from ' + it.origin : ''}` })),
        h('div', { class: 'rt-actions' }, sel,
          h('button', { type: 'button', onclick: async () => { const v = await canvas.load(it.id); download(v, it.name.endsWith('.txt') ? it.name : 'river-kept.txt'); } }, 'Download'),
          h('button', { type: 'button', onclick: async () => { await canvas.remove(it.id); refresh(); } }, 'Remove')));
    }));
  };
  clear.addEventListener('click', async () => { if (confirm('Remove every kept item from Canvas on this device?')) { await canvas.clear(); refresh(); } });
  await refresh();
  initPassport(refresh);
}

async function initPassport(refreshCanvas) {
  const exp = $('#rt-pass-export'), withFiles = $('#rt-pass-files'), size = $('#rt-pass-size'), imp = $('#rt-pass-import'), preview = $('#rt-pass-preview'), status = $('#rt-pass-status');
  if (!exp) return;
  const updateSize = async () => { try { const used = (await canvas.list()).reduce((n, i) => n + i.size, 0); size.textContent = withFiles.checked ? `Kept files add about ${formatBytes(Math.ceil(used * 4 / 3))} (Base64).` : 'Kept files will not be included.'; } catch { size.textContent = ''; } };
  withFiles.addEventListener('change', updateSize); updateSize();
  exp.addEventListener('click', async () => {
    const { exportPassport } = await import('./passport.mjs');
    try {
      const items = withFiles.checked ? await canvas.list() : [];
      const bundle = await exportPassport(prefs.read(), items);
      const text = JSON.stringify(bundle, null, 2);
      download(text, `river-passport-${new Date().toISOString().slice(0, 10)}.json`);
      status.textContent = `Passport downloaded: ${bundle.favorites.length} favourites, ${bundle.workflows.length} workflows, ${bundle.files.length} files.`;
    } catch (e) { status.textContent = e.message || 'Could not create the Passport.'; }
  });
  const handleImport = async () => {
    const f = imp.files[0]; imp.value = '';
    if (!f) return;
    const { parsePassport, PASSPORT_MAX } = await import('./passport.mjs');
    if (f.size > PASSPORT_MAX) { status.textContent = 'That file is larger than a Passport can be (64 MiB).'; return; }
    const r = parsePassport(await f.text(), { knownTools: new Set((await loadManifest().catch(() => ({ tools: [] }))).tools.map((t) => t.id)) });
    if (!r.ok) { status.textContent = r.error; preview.hidden = true; return; }
    const b = r.value;
    preview.hidden = false;
    preview.replaceChildren(h('p', { text: `This Passport (created ${b.created || 'unknown date'}) contains ${b.favorites.length} favourites, ${b.workflows.length} workflows and ${b.files.length} files.${r.warnings.length ? ' Notes: ' + r.warnings.join(' ') : ''}` }),
      h('button', { type: 'button', class: 'rt-primary', onclick: async () => {
        prefs.update((p) => {
          p.favorites = [...new Set([...p.favorites, ...b.favorites])];
          const ids = new Set(p.workflows.map((w) => w.id));
          p.workflows = [...p.workflows, ...b.workflows.filter((w) => !ids.has(w.id))];
        });
        let n = 0;
        const { verifyFiles } = await import('./passport.mjs');
        const damaged = new Set(await verifyFiles(b.files));
        for (const file of b.files.filter((x) => !damaged.has(x.name))) { try { await canvas.put(file.kind === 'text' ? file.text : { name: file.name, mime: file.mime, bytes: file.bytes }, { origin: 'passport', name: file.name }); n++; } catch (e) { status.textContent = e.message; break; } }
        status.textContent = `Imported ${b.favorites.length} favourites, ${b.workflows.length} workflows and ${n} files.${damaged.size ? ` Skipped ${damaged.size} file(s) that failed the integrity check: ${[...damaged].join(', ')}.` : ''}`;
        preview.hidden = true; refreshCanvas?.();
      } }, 'Import into this browser'), h('button', { type: 'button', onclick: () => { preview.hidden = true; status.textContent = 'Import cancelled.'; } }, 'Cancel'));
  };
  imp.addEventListener('change', handleImport);
  if (imp.files?.length) handleImport();
}

// ---------------------------------------------------------------- River Pocket offline (index)
function initOffline() {
  const box = $('[data-offline]');
  if (!box) return;
  const save = $('[data-offline-save]', box), forget = $('[data-offline-forget]', box), status = $('#rt-offline-status');
  if (!('serviceWorker' in navigator) || !window.isSecureContext) { status.textContent = 'This browser cannot save River Tools for offline use.'; return; }
  const scope = BASE;
  const show = async () => {
    const reg = await navigator.serviceWorker.getRegistration(scope);
    const saved = Boolean(reg?.active);
    save.hidden = saved; forget.hidden = !saved;
    let size = '';
    try { const m = await (await fetch(BASE + 'offline-cache.json', { cache: 'no-store' })).json(); size = ` (${m.files.length} files, ${formatBytes(m.bytes)})`; } catch { /* offline */ }
    status.textContent = saved ? `River Tools are saved on this device and work offline${size}.` : `Not saved yet${size}.`;
  };
  save.addEventListener('click', async () => {
    save.disabled = true; status.textContent = 'Saving River Tools on this device…';
    try {
      const reg = await navigator.serviceWorker.register(BASE + 'sw.js', { scope });
      const w = reg.installing || reg.waiting || reg.active;
      if (w && w.state !== 'activated') await new Promise((ok, no) => w.addEventListener('statechange', () => { if (w.state === 'activated') ok(); if (w.state === 'redundant') no(new Error('install failed')); }));
      await show();
    } catch { status.textContent = 'Saving failed. Check your connection and free storage, then try again.'; }
    save.disabled = false;
  });
  forget.addEventListener('click', async () => {
    const reg = await navigator.serviceWorker.getRegistration(scope);
    reg?.active?.postMessage('river-tools:forget');
    for (const key of await caches.keys()) if (key.startsWith('river-tools-offline-v1-')) await caches.delete(key);
    await reg?.unregister();
    status.textContent = 'The offline copy was removed.'; save.hidden = false; forget.hidden = true;
  });
  show();
}

// ---------------------------------------------------------------- River Compass
async function initCompass() {
  const form = $('[data-compass]');
  if (!form) return;
  const list = $('#rt-compass-list'), status = $('#rt-compass-status'), more = $('#rt-compass-more');
  const noticesEl = $('#rt-compass-notices'), abstainEl = $('#rt-compass-abstention');
  const unverifiedBox = $('#rt-compass-unverified'), unverifiedSummary = $('#rt-unverified-summary'), unverifiedList = $('#rt-unverified-list');
  const compareBox = $('#rt-compass-compare'), compareBody = $('#rt-compare-body'), compareClear = $('#rt-compare-clear');

  let data;
  try { data = await (await fetch('/freebies/data/compass.json')).json(); } catch { status.textContent = 'Personal ranking needs the Compass data, which could not load. The default ranking is shown.'; return; }
  const { FACTORS, DEFAULT_WEIGHTS, rank, explain, sanitizeWeights } = await import('./compass-score.mjs');
  const { runOutcomeSearch } = await import('./outcome-search.mjs');

  const RIGHTS = { allowed: 'Commercial use allowed', restricted: 'Commercial use restricted', noncommercial_only: 'Non-commercial only' };
  const yn = (v) => (v === true ? 'Yes' : v === false ? 'No' : 'Unknown');
  const access = Object.fromEntries($$('.rt-compass-item').map((li) => [li.dataset.slug, li.querySelector('.rt-tags span')?.textContent]));
  const bySlug = new Map(data.items.map((it) => [it.slug, it]));
  const ranges = $$('[data-weight]', form);
  const allCheckKeys = ['commercial', 'noAccount', 'phone', 'noGpu', 'open', 'noWatermark', 'noUpload', 'noCard', 'freeCertificate', 'aiOnly'];
  const outcomeOnlyKeys = ['noWatermark', 'noUpload', 'noCard', 'freeCertificate', 'aiOnly'];
  let limit = 40;
  const comparedSlugs = [];

  const params = new URLSearchParams(location.search);
  if (params.has('q')) form.q.defaultValue = params.get('q').slice(0, 160);
  const journey = params.get('journey');
  if (!form.journey.value && data.journeys.some((j) => j.id === journey)) form.journey.value = journey;
  for (const key of allCheckKeys) {
    if (form[key] && params.has(key)) form[key].defaultChecked = params.get(key) === '1';
  }
  for (const range of ranges) {
    const key = range.dataset.weight;
    const value = params.get('w.' + key);
    if (value !== null) range.defaultValue = String(sanitizeWeights({ [key]: value })[key]);
    range.nextElementSibling.textContent = range.value;
  }

  const renderCompare = () => {
    if (!compareBox || !compareBody) return;
    if (comparedSlugs.length === 0) {
      compareBox.hidden = true;
      compareBody.replaceChildren();
      return;
    }
    compareBox.hidden = false;
    const picked = comparedSlugs.map((s) => bySlug.get(s)).filter(Boolean);
    const rows = [
      ['Access type', (it) => access[it.slug] || it.access_class?.replace(/_/g, ' ') || 'Unknown'],
      ['Free limits', (it) => it.limits || 'Unknown'],
      ['First paywall', (it) => it.first_paywall || 'None documented'],
      ['Commercial use', (it) => RIGHTS[it.commercial_use] || 'Unknown'],
      ['No card required', (it) => yn(it.claims?.no_card)],
      ['No watermark', (it) => yn(it.claims?.no_watermark)],
      ['Stays on device (no upload)', (it) => yn(it.claims?.no_upload)],
      ['Phone friendly', (it) => yn(it.phone_friendly)],
      ['Needs GPU', (it) => yn(it.gpu_required)],
      ['Region', (it) => it.region || 'Unknown'],
      ['Last checked', (it) => (it.last_verified ? it.last_verified.slice(0, 10) : 'Unknown')]
    ];
    const table = h('table', { class: 'rt-compare-table' },
      h('caption', { class: 'rt-visually-hidden', text: 'Side-by-side comparison of selected resources' }),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col', text: 'Question' }),
        ...picked.map((it) => h('th', { scope: 'col' }, h('a', { href: it.url, text: it.title })))
      )),
      h('tbody', {}, rows.map(([label, fn]) => {
        const vals = picked.map((it) => fn(it));
        const differs = new Set(vals).size > 1;
        return h('tr', { class: differs ? 'rt-diff-row' : '' },
          h('th', { scope: 'row', text: label }),
          ...vals.map((val, idx) => h('td', { 'data-item': picked[idx].title, class: differs ? 'rt-diff-cell' : '', text: val }))
        );
      }))
    );
    compareBody.replaceChildren(table);
  };

  if (compareClear) {
    compareClear.addEventListener('click', () => {
      comparedSlugs.length = 0;
      for (const cb of $$('[data-compare-slug]', list)) cb.checked = false;
      renderCompare();
    });
  }

  const weights = () => Object.fromEntries(ranges.map((r) => [r.dataset.weight, Number(r.value)]));
  const item = (it, outcomeMode) => {
    const scoreNum = outcomeMode ? Math.round(it.relevance_score ?? 0) : Math.round((it.score ?? 0) * 100);
    const whyText = outcomeMode ? it.fit_explanation : explain(it, weights());
    const cb = h('input', { type: 'checkbox', 'data-compare-slug': it.slug });
    cb.checked = comparedSlugs.includes(it.slug);
    cb.addEventListener('change', () => {
      const idx = comparedSlugs.indexOf(it.slug);
      if (cb.checked && idx === -1) {
        if (comparedSlugs.length >= 3) { cb.checked = false; status.textContent = 'Compare holds up to 3 items. Clear one before adding another.'; return; }
        comparedSlugs.push(it.slug);
      } else if (!cb.checked && idx !== -1) {
        comparedSlugs.splice(idx, 1);
      }
      renderCompare();
    });
    return h('li', { class: 'rt-compass-item', 'data-slug': it.slug }, h('article', {},
      h('h3', {},
        h('a', { href: it.url, text: it.title }),
        it.badge ? h('span', { class: 'rt-role-badge', text: it.badge }) : null,
        ' ',
        h('span', { class: 'rt-score', title: outcomeMode ? '100-point outcome fit score' : 'Compass score', text: String(scoreNum) })
      ),
      h('p', { text: it.summary }),
      h('p', { class: 'rt-tags' },
        h('span', { text: access[it.slug] || it.access_class?.replace(/_/g, ' ') || 'Access type unknown' }),
        h('span', { text: RIGHTS[it.commercial_use] || 'Commercial use unknown' }),
        h('span', { text: 'Phone: ' + yn(it.phone_friendly) }),
        h('span', { text: 'Needs GPU: ' + yn(it.gpu_required) }),
        h('span', { text: 'Checked ' + (it.last_verified ? it.last_verified.slice(0, 10) : 'Unknown') })
      ),
      h('p', { class: 'rt-why', text: whyText }),
      it.key_limitation ? h('p', { class: 'rt-limit-note' }, h('strong', { text: 'Key limitation: ' }), it.key_limitation) : null,
      h('p', { class: 'rt-item-actions' },
        h('a', { href: it.canonical_url || it.url, target: '_blank', rel: 'noopener noreferrer', text: (it.action_verb || 'Open provider') + ' ↗' }),
        ' · ',
        h('label', { class: 'rt-compare-pick' }, cb, ' Compare')
      ),
      h('details', {}, h('summary', { text: 'Why this score' }),
        h('dl', { class: 'rt-factors' }, FACTORS.map((f) => {
          const v = it.factors[f.id];
          return h('div', {}, h('dt', { text: f.label }), h('dd', {}, v === null ? h('span', { class: 'rt-unknown', text: 'Unknown' }) : [h('meter', { min: '0', max: '1', value: String(v), 'aria-label': f.label }), ' ', h('span', { text: Math.round(v * 100) + '%' })]));
        })),
        it.limits ? h('p', {}, h('strong', { text: 'Published limits:' }), ' ' + it.limits) : null
      )
    ));
  };

  const apply = () => {
    const req = Object.fromEntries(allCheckKeys.map((k) => [k, Boolean(form[k]?.checked)]));
    const queryStr = form.q.value.trim();
    const useOutcome = queryStr.length > 0 || outcomeOnlyKeys.some((k) => req[k]);

    if (noticesEl) { noticesEl.hidden = true; noticesEl.replaceChildren(); }
    if (abstainEl) { abstainEl.hidden = true; abstainEl.replaceChildren(); }
    if (unverifiedBox) { unverifiedBox.hidden = true; unverifiedList.replaceChildren(); }

    let out = [];
    if (useOutcome) {
      const res = runOutcomeSearch(data.items, queryStr, { req, journey: form.journey.value, asOf: data.asOf, synonyms: data.synonyms });
      if (res.notices?.length && noticesEl) {
        noticesEl.hidden = false;
        noticesEl.replaceChildren(...res.notices.map((n) => h('p', { text: n })));
        if (res.redirect_hint) {
          noticesEl.append(h('p', {}, h('a', { href: res.redirect_hint, text: 'Open Signal saved-tool change tracker →' })));
        }
      }
      if (res.mode === 'saved_changes_route') {
        list.replaceChildren();
        more.hidden = true;
        status.textContent = 'Routed to saved-tool change tracker on River Signal.';
      } else {
        out = res.results;
        list.replaceChildren(...out.slice(0, limit).map((it) => item(it, true)));
        more.hidden = out.length <= limit;
        status.textContent = out.length
          ? `Showing ${Math.min(limit, out.length)} of ${out.length} confirmed matching resources (catalog of ${data.items.length}).`
          : `0 confirmed matching resources (catalog of ${data.items.length}).`;
        if (res.abstention && abstainEl) {
          abstainEl.hidden = false;
          abstainEl.replaceChildren(
            h('h3', { text: 'No confirmed match for every requirement' }),
            h('p', { text: res.abstention.message }),
            h('ul', {}, res.abstention.obstacles.map((o) => h('li', { text: o }))),
            res.abstention.protected_note ? h('p', { class: 'rt-quiet', text: res.abstention.protected_note }) : null,
            res.abstention.relaxable_constraints.length ? h('p', { text: 'Relaxable constraints: ' + res.abstention.relaxable_constraints.join(', ') }) : null,
            res.abstention.fallback_suggestion ? h('p', {}, h('a', { href: res.abstention.fallback_suggestion.href, text: res.abstention.fallback_suggestion.label + ' →' })) : null
          );
        }
        if (res.unverified?.length && unverifiedBox) {
          unverifiedBox.hidden = false;
          unverifiedSummary.textContent = `Show ${res.unverified.length} unverified task match(es) lacking positive proof`;
          unverifiedList.replaceChildren(...res.unverified.map((u) =>
            h('li', {}, h('a', { href: u.url, text: u.title }), ' — ', h('span', { class: 'rt-quiet', text: u.key_limitation }))
          ));
        }
      }
    } else {
      out = rank(data.items, { weights: weights(), req, query: '', journey: form.journey.value });
      list.replaceChildren(...out.slice(0, limit).map((it) => item(it, false)));
      more.hidden = out.length <= limit;
      status.textContent = out.length
        ? `Showing ${Math.min(limit, out.length)} of ${out.length} matching resources (catalog of ${data.items.length}).`
        : 'Nothing matches every must-have. Remove a filter or try a broader word.';
    }

    const next = new URLSearchParams();
    if (queryStr) next.set('q', queryStr);
    if (form.journey.value) next.set('journey', form.journey.value);
    for (const [k, v] of Object.entries(req)) if (v) next.set(k, '1');
    for (const r of ranges) if (Number(r.value) !== DEFAULT_WEIGHTS[r.dataset.weight]) next.set('w.' + r.dataset.weight, r.value);
    history.replaceState(null, '', location.pathname + (next.size ? '?' + next : ''));
  };

  form.addEventListener('submit', (e) => { e.preventDefault(); limit = 40; apply(); });
  form.addEventListener('input', (e) => { if (e.target.matches('[data-weight]')) e.target.nextElementSibling.textContent = e.target.value; limit = 40; apply(); });
  $('[data-reset-weights]', form).addEventListener('click', () => { for (const r of ranges) { r.value = DEFAULT_WEIGHTS[r.dataset.weight]; r.nextElementSibling.textContent = r.value; } apply(); });
  more.addEventListener('click', () => { limit += 40; apply(); });
  apply();
}

// ---------------------------------------------------------------- River Signal saved-item tracker
async function initSignalSavedImpact() {
  const host = $('#rt-signal-saved-list');
  const cursorEl = $('#rt-signal-cursor');
  const ackBtn = $('#rt-signal-ack');
  const resetBtn = $('#rt-signal-reset');
  if (!host || !cursorEl) return;

  let signal;
  try { signal = await (await fetch('/freebies/data/signal.json')).json(); } catch { return; }

  const readJsonLS = (k, fb) => {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch { return fb; }
  };
  const writeJsonLS = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
  };

  const render = () => {
    const saved = readJsonLS('river_saved_resources_v1', []);
    const savedArr = Array.isArray(saved) ? saved : [];
    const savedIds = new Set(savedArr.map((s) => s.stable_id || s.id).filter(Boolean));
    const savedSlugs = new Set(savedArr.map((s) => s.slug).filter(Boolean));
    const lastSeen = readJsonLS('river_last_seen_v1', null);
    const ackVer = Number(lastSeen?.catalog_version || 0);
    const curVer = Number(signal.catalogVersion || 0);

    const sinceAck = (signal.material || []).filter((m) => (m.catalog_version || 0) > ackVer);
    const affectingSaved = sinceAck.filter((m) => savedIds.has(m.stable_id) || savedSlugs.has(m.slug));

    if (ackVer > 0 && ackVer < curVer) {
      cursorEl.textContent = `Comparing since your last acknowledged release v${ackVer} → current v${curVer}: ${sinceAck.length} substantive change(s), ${affectingSaved.length} affecting your ${savedArr.length} saved item(s).`;
    } else if (ackVer >= curVer && curVer > 0) {
      cursorEl.textContent = `You acknowledged release v${ackVer}. Watching ${savedArr.length} saved item(s) for future changes.`;
    }

    host.replaceChildren();
    if (affectingSaved.length > 0) {
      host.append(
        h('p', { class: 'rt-limit-note', text: `${affectingSaved.length} change(s) affect tools you saved:` }),
        h('ul', { class: 'rt-signal-list' }, affectingSaved.map((m) =>
          h('li', {}, h('a', { href: m.href, text: m.title }), ` (${m.event_type || 'updated'}, v${m.catalog_version}): ${m.task_impact || 'Terms updated.'}`)
        ))
      );
    } else if (savedArr.length > 0) {
      host.append(h('p', { class: 'rt-quiet', text: `None of your ${savedArr.length} saved resource(s) had a recorded restriction since v${ackVer || curVer}.` }));
    }

    if (ackBtn) ackBtn.hidden = !(curVer > 0 && ackVer < curVer);
    if (resetBtn) resetBtn.hidden = !(ackVer > 0);
  };

  if (ackBtn) {
    ackBtn.addEventListener('click', () => {
      writeJsonLS('river_last_seen_v1', { catalog_version: signal.catalogVersion, seen_at: new Date().toISOString() });
      render();
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      try { localStorage.removeItem('river_last_seen_v1'); } catch {}
      render();
    });
  }
  render();
}

initPalette();
initIndex();
initOffline();
initCompass();
initSignalSavedImpact();
initToolPage();
initWorkflows();
initCanvas();

