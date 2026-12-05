// PDF page tools built on pdf-lib 1.17.1 (MIT), loaded lazily inside run() so importing this
// module stays cheap and DOM-free. Every tool works on bytes the user selected and returns new
// bytes; nothing leaves the device. Determinism: documents are loaded and created with
// `updateMetadata: false` (pdf-lib then writes no Producer/CreationDate/ModDate/ID of its own) and
// saved with `useObjectStreams: false, updateFieldAppearances: false`, so equal inputs give equal
// bytes. Encrypted PDFs are refused (UNSUPPORTED); text extraction is out of scope.
import { defineTool, fail, file, renameExt } from '../core.mjs';
import { loadPdfLib } from './vendor.mjs';

export const MAX_PAGES = 2000;
const MAX_SPEC = 2000;
const MAX_SELECTION = 10000;
const PERMS = ['read-selected-files', 'local-memory'];
const PDF_ACCEPT = 'application/pdf,.pdf';
const PT_PER_MM = 72 / 25.4;
const PAPER = Object.freeze({ a4: [595.28, 841.89], letter: [612, 792], a3: [841.89, 1190.55], a5: [419.53, 595.28], legal: [612, 1008] });
const PAPER_OPTIONS = [{ value: 'a4', label: 'A4 (210 × 297 mm)' }, { value: 'letter', label: 'US Letter (8.5 × 11 in)' }, { value: 'a3', label: 'A3 (297 × 420 mm)' }, { value: 'a5', label: 'A5 (148 × 210 mm)' }, { value: 'legal', label: 'US Legal (8.5 × 14 in)' }];

const p = (spec) => defineTool({ category: 'pdf', version: 1, permissions: PERMS, deterministic: true, runtime: 'any', input: 'pdf', output: 'pdf', accept: PDF_ACCEPT, ...spec });
const short = (name) => { const s = String(name || 'This PDF'); return s.length > 60 ? s.slice(0, 57) + '…' : s; };
const SAVE = Object.freeze({ useObjectStreams: false, updateFieldAppearances: false });

/**
 * Parse a page selection such as "1-3,5,8-" into 1-based page numbers, in the order written.
 * Supports `n`, `a-b`, `a-` (to the end), `-b` (from the start), descending ranges (`5-3`),
 * `last`/`end` as a page number and `all`. Throws INPUT errors for anything else.
 */
export function parsePageRanges(spec, pageCount) {
  if (!Number.isInteger(pageCount) || pageCount < 1) fail('INPUT', 'The PDF has no pages.');
  const text = String(spec ?? '').trim().toLowerCase();
  if (!text) fail('INPUT', 'Enter the pages to use, for example 1-3,5,8-.');
  if (text.length > MAX_SPEC) fail('INPUT', 'The page list is too long.');
  if (text === 'all') return Array.from({ length: pageCount }, (_, i) => i + 1);
  const num = (s, part) => {
    if (s === 'last' || s === 'end') return pageCount;
    if (!/^\d{1,6}$/.test(s)) fail('INPUT', `"${part.slice(0, 20)}" is not a page number or range. Use a format like 1-3,5,8-.`);
    const n = Number(s);
    if (n < 1) fail('INPUT', 'Page numbers start at 1.');
    if (n > pageCount) fail('INPUT', `Page ${n} does not exist; this PDF has ${pageCount} page${pageCount === 1 ? '' : 's'}.`);
    return n;
  };
  const out = [];
  for (const raw of text.split(/[,;]/)) {
    const part = raw.replace(/\s+/g, '');
    if (!part) continue;
    const dash = part.indexOf('-');
    let a, b;
    if (dash === -1) { a = b = num(part, part); }
    else {
      if (part.indexOf('-', dash + 1) !== -1) fail('INPUT', `"${part.slice(0, 20)}" is not a valid range.`);
      const left = part.slice(0, dash), right = part.slice(dash + 1);
      if (!left && !right) fail('INPUT', 'A range needs at least one page number.');
      a = left ? num(left, part) : 1;
      b = right ? num(right, part) : pageCount;
    }
    const step = a <= b ? 1 : -1;
    for (let i = a; ; i += step) { out.push(i); if (out.length > MAX_SELECTION) fail('INPUT', 'The page list selects too many pages.'); if (i === b) break; }
  }
  if (!out.length) fail('INPUT', 'Enter the pages to use, for example 1-3,5,8-.');
  return out;
}

async function lib() { return loadPdfLib(); }

/** Load a PDF safely: refuse encryption, bound page count, map parser crashes to INPUT. */
async function openPdf(L, f, { allowEncrypted = false } = {}) {
  let doc;
  // pdf-lib's EncryptedPDFError does not survive `instanceof` (ES5 Error subclass), so load with
  // ignoreEncryption and test `isEncrypted` explicitly.
  try { doc = await L.PDFDocument.load(f.bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false }); }
  catch { fail('INPUT', `${short(f.name)} could not be read as a PDF. It may be damaged or not a real PDF.`); }
  if (doc.isEncrypted && !allowEncrypted) fail('UNSUPPORTED', `${short(f.name)} is encrypted or password-protected. Remove the protection in the app that created it, then try again.`);
  let n;
  try { n = doc.getPageCount(); } catch { fail('INPUT', `${short(f.name)} has a damaged page tree and cannot be edited.`); }
  if (!n) fail('INPUT', `${short(f.name)} has no pages.`);
  if (n > MAX_PAGES) fail('LIMIT', `${short(f.name)} has ${n} pages; this tool handles at most ${MAX_PAGES}.`);
  return doc;
}

async function save(doc, name) {
  let bytes;
  try { bytes = await doc.save(SAVE); } catch { fail('INPUT', 'The PDF could not be rewritten. It may use features this tool does not support.'); }
  return file(name, 'application/pdf', bytes);
}

/** Visible box (CropBox, falling back to MediaBox) and normalised /Rotate of a page. */
function geometry(page) {
  const box = page.getCropBox();
  const r = (((page.getRotation().angle || 0) % 360) + 360) % 360;
  const rot = r === 90 || r === 180 || r === 270 ? r : 0;
  const sideways = rot === 90 || rot === 270;
  return { box, rot, vw: sideways ? box.height : box.width, vh: sideways ? box.width : box.height };
}

/** Map a point in visual (as-displayed) coordinates to user space for a rotated page. */
export function toUser(g, vx, vy) {
  const { box: { x, y, width: W, height: H }, rot } = g;
  if (rot === 90) return { x: x + W - vy, y: y + vx };
  if (rot === 180) return { x: x + W - vx, y: y + H - vy };
  if (rot === 270) return { x: x + vy, y: y + H - vx };
  return { x: x + vx, y: y + vy };
}

function requireWinAnsi(font, text, what) {
  try { font.encodeText(text); } catch { fail('INPUT', `${what} can only use characters from the standard PDF Latin font (for example A–Z, digits, accents and common punctuation).`); }
}

/** Embed `src` pages into a new document and draw them scaled into `slots` (visual boxes). */
function drawFitted(L, page, emb, g, slot) {
  const s = Math.min(slot.w / g.vw, slot.h / g.vh);
  const dw = g.vw * s, dh = g.vh * s;
  const bx = slot.x + (slot.w - dw) / 2, by = slot.y + (slot.h - dh) / 2;
  const w = emb.width * s, h = emb.height * s;
  const at = g.rot === 90 ? { x: bx, y: by + w } : g.rot === 180 ? { x: bx + w, y: by + h } : g.rot === 270 ? { x: bx + h, y: by } : { x: bx, y: by };
  page.drawPage(emb, { x: at.x, y: at.y, xScale: s, yScale: s, rotate: L.degrees(-g.rot) });
}

const boundsOf = (g) => ({ left: g.box.x, bottom: g.box.y, right: g.box.x + g.box.width, top: g.box.y + g.box.height });

// ---------------------------------------------------------------------------------------
// Fixtures for executable examples (built with pdf-lib itself; no binary blobs in source).

/** Build a PDF whose pages have the given [width, height] sizes and draw the page number on each. */
export async function makeFixturePdf(sizes = [[200, 300], [400, 300], [300, 300]], { title } = {}) {
  const L = await lib();
  const doc = await L.PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(L.StandardFonts.Helvetica);
  sizes.forEach(([w, h], i) => { const pg = doc.addPage([w, h]); pg.drawText(`Page ${i + 1}`, { x: 10, y: 10, size: 12, font }); });
  if (title) { doc.setTitle(title); doc.setAuthor('River fixture'); doc.setProducer('pdf-lib fixture'); doc.setCreationDate(new Date(Date.UTC(2020, 0, 2, 3, 4, 5))); }
  return doc.save(SAVE);
}
const fixture = (sizes, name = 'sample.pdf', opts) => async () => file(name, 'application/pdf', await makeFixturePdf(sizes, opts));
const THREE = [[200, 300], [400, 300], [300, 300]];
/** Reload an output PDF and return [w, h, rotation] per page. */
export async function pageShapes(out) {
  const L = await lib();
  const doc = await L.PDFDocument.load(out.bytes, { updateMetadata: false });
  return doc.getPages().map((pg) => { const { width, height } = pg.getSize(); return [Math.round(width), Math.round(height), pg.getRotation().angle]; });
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const notPdf = async () => file('broken.pdf', 'application/pdf', new TextEncoder().encode('%PDF-1.4\nthis is not really a pdf\n%%EOF'));

/** A syntactically valid PDF whose trailer declares /Encrypt (pdf-lib cannot write encryption). */
export function makeEncryptedFixture() {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>',
    '<< /Filter /Standard /V 1 /R 2 /O <' + '00'.repeat(32) + '> /U <' + '00'.repeat(32) + '> /P -4 >>'];
  let s = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Encrypt 4 0 R /ID [<0102> <0102>] >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(s);
}
const encrypted = async () => file('locked.pdf', 'application/pdf', makeEncryptedFixture());

// ---------------------------------------------------------------------------------------

function fmtNum(n) { return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : 'Unknown'; }
function paperName(w, h) {
  const [a, b] = w <= h ? [w, h] : [h, w];
  for (const [k, [pw, ph]] of Object.entries(PAPER)) if (Math.abs(a - pw) <= 1.5 && Math.abs(b - ph) <= 1.5) return ` (${PAPER_OPTIONS.find((o) => o.value === k).label.split(' (')[0]}${w > h ? ', landscape' : ''})`;
  return '';
}
function safeDate(fn) { try { const d = fn(); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : 'Unknown'; } catch { return 'Unknown'; } }
function safeStr(fn) { try { const v = fn(); return typeof v === 'string' && v.trim() ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 300) : 'Unknown'; } catch { return 'Unknown'; } }

export const tools = [
  p({ id: 'pdf.merge', slug: 'merge-pdf', title: 'Merge PDFs', summary: 'Combine several PDF files into one document, keeping pages in the order the files were chosen.', tags: ['combine', 'join', 'office'],
    input: 'pdf[]',
    run: async (files, _p, ctx) => {
      if (files.length < 2) fail('INPUT', 'Choose at least two PDF files to merge.');
      const L = await lib(); const out = await L.PDFDocument.create({ updateMetadata: false }); let total = 0;
      for (const [i, f] of files.entries()) {
        ctx.check(); const src = await openPdf(L, f); total += src.getPageCount();
        if (total > MAX_PAGES) fail('LIMIT', `The merged PDF would have more than ${MAX_PAGES} pages.`);
        for (const pg of await out.copyPages(src, src.getPageIndices())) out.addPage(pg);
        ctx.progress((i + 1) / files.length);
      }
      return save(out, renameExt(files[0].name.replace(/\.pdf$/i, '') + '-merged', 'pdf'));
    },
    examples: [
      { input: async () => [await fixture([[200, 300]], 'a.pdf')(), await fixture([[400, 300], [300, 300]], 'b.pdf')()], check: async (o) => same(await pageShapes(o), [[200, 300, 0], [400, 300, 0], [300, 300, 0]]) && o.name === 'a-merged.pdf' },
      { input: async () => [await fixture([[200, 300]])(), await encrypted()], error: 'UNSUPPORTED' },
    ] }),

  p({ id: 'pdf.split', slug: 'split-pdf', title: 'Split PDF', summary: 'Split a PDF into separate files of one page each, or into chunks of a chosen number of pages.', tags: ['split', 'pages', 'office'],
    output: 'pdf[]',
    params: [{ id: 'every', label: 'Pages per file', kind: 'int', default: 1, min: 1, max: MAX_PAGES }],
    run: async (f, p, ctx) => {
      const L = await lib(); const src = await openPdf(L, f); const n = src.getPageCount();
      const base = f.name.replace(/\.pdf$/i, ''); const width = String(n).length; const out = [];
      for (let start = 0; start < n; start += p.every) {
        ctx.check(); const end = Math.min(n, start + p.every); const doc = await L.PDFDocument.create({ updateMetadata: false });
        for (const pg of await doc.copyPages(src, Array.from({ length: end - start }, (_, k) => start + k))) doc.addPage(pg);
        const label = end - start === 1 ? String(start + 1).padStart(width, '0') : `${String(start + 1).padStart(width, '0')}-${String(end).padStart(width, '0')}`;
        out.push(await save(doc, renameExt(`${base}-p${label}`, 'pdf'))); ctx.progress(end / n);
      }
      return out;
    },
    examples: [
      { input: fixture(THREE), check: async (o) => o.length === 3 && same(await pageShapes(o[1]), [[400, 300, 0]]) && o[0].name === 'sample-p1.pdf' },
      { input: fixture(THREE), params: { every: 2 }, check: async (o) => o.length === 2 && (await pageShapes(o[0])).length === 2 && o[0].name === 'sample-p1-2.pdf' && o[1].name === 'sample-p3.pdf' },
      { input: notPdf, error: 'INPUT' },
    ] }),

  p({ id: 'pdf.extract-pages', slug: 'extract-pdf-pages', title: 'Extract PDF pages', summary: 'Copy selected pages, such as 1-3,5,8-, into a new PDF in the order you list them.', tags: ['pages', 'select', 'office'],
    params: [{ id: 'pages', label: 'Pages (e.g. 1-3,5,8-)', kind: 'string', default: '1', required: true, maxLength: MAX_SPEC, help: 'Commas separate items; a-b is a range; 8- means page 8 to the end; "last" is the final page.' }],
    run: async (f, p) => {
      const L = await lib(); const src = await openPdf(L, f); const order = parsePageRanges(p.pages, src.getPageCount());
      if (order.length > MAX_PAGES) fail('LIMIT', `Select at most ${MAX_PAGES} pages.`);
      const doc = await L.PDFDocument.create({ updateMetadata: false });
      for (const pg of await doc.copyPages(src, order.map((n) => n - 1))) doc.addPage(pg);
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-extract', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { pages: '3,1' }, check: async (o) => same(await pageShapes(o), [[300, 300, 0], [200, 300, 0]]) },
      { input: fixture(THREE), params: { pages: '2-' }, check: async (o) => same(await pageShapes(o), [[400, 300, 0], [300, 300, 0]]) },
      { input: fixture(THREE), params: { pages: '4' }, error: 'INPUT' },
      { input: fixture(THREE), params: { pages: '1-x' }, error: 'INPUT' },
    ] }),

  p({ id: 'pdf.delete-pages', slug: 'delete-pdf-pages', title: 'Delete PDF pages', summary: 'Remove selected pages from a PDF and keep everything else, including document metadata.', tags: ['pages', 'remove', 'office'],
    params: [{ id: 'pages', label: 'Pages to delete (e.g. 2,4-6)', kind: 'string', default: '1', required: true, maxLength: MAX_SPEC }],
    run: async (f, p) => {
      const L = await lib(); const doc = await openPdf(L, f); const n = doc.getPageCount();
      const del = [...new Set(parsePageRanges(p.pages, n))].sort((a, b) => b - a);
      if (del.length >= n) fail('INPUT', 'That would delete every page. Leave at least one page.');
      for (const k of del) doc.removePage(k - 1);
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-edited', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { pages: '2' }, check: async (o) => same(await pageShapes(o), [[200, 300, 0], [300, 300, 0]]) },
      { input: fixture(THREE), params: { pages: 'all' }, error: 'INPUT' },
    ] }),

  p({ id: 'pdf.reorder-pages', slug: 'reorder-pdf-pages', title: 'Reorder PDF pages', summary: 'Put PDF pages in a new order from a list like 3,1,2, or reverse the whole document.', tags: ['pages', 'sort', 'office'],
    params: [
      { id: 'mode', label: 'Order', kind: 'enum', default: 'custom', options: [{ value: 'custom', label: 'Custom list' }, { value: 'reverse', label: 'Reverse all pages' }] },
      { id: 'order', label: 'New order (e.g. 3,1,2)', kind: 'string', default: '', maxLength: MAX_SPEC, help: 'Each page at most once. Pages you leave out are kept after the listed ones unless you untick the option below.' },
      { id: 'appendRest', label: 'Keep unlisted pages at the end', kind: 'bool', default: true },
    ],
    run: async (f, p) => {
      const L = await lib(); const doc = await openPdf(L, f); const n = doc.getPageCount();
      let order;
      if (p.mode === 'reverse') order = Array.from({ length: n }, (_, i) => n - i);
      else {
        if (!p.order.trim()) fail('PARAM', 'Enter the new page order, for example 3,1,2.');
        order = parsePageRanges(p.order, n);
        if (new Set(order).size !== order.length) fail('INPUT', 'Each page can appear only once in the new order. Use Extract PDF pages to duplicate pages.');
        if (p.appendRest) { const seen = new Set(order); for (let i = 1; i <= n; i++) if (!seen.has(i)) order.push(i); }
      }
      const pages = doc.getPages();
      for (let i = n - 1; i >= 0; i--) doc.removePage(i);
      for (const k of order) doc.addPage(pages[k - 1]);
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-reordered', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { order: '3,1,2' }, check: async (o) => same(await pageShapes(o), [[300, 300, 0], [200, 300, 0], [400, 300, 0]]) },
      { input: fixture(THREE), params: { order: '2' }, check: async (o) => same(await pageShapes(o), [[400, 300, 0], [200, 300, 0], [300, 300, 0]]) },
      { input: fixture(THREE), params: { order: '2', appendRest: false }, check: async (o) => same(await pageShapes(o), [[400, 300, 0]]) },
      { input: fixture(THREE), params: { mode: 'reverse' }, check: async (o) => same(await pageShapes(o), [[300, 300, 0], [400, 300, 0], [200, 300, 0]]) },
      { input: fixture(THREE), params: { order: '1,1' }, error: 'INPUT' },
    ] }),

  p({ id: 'pdf.rotate', slug: 'rotate-pdf', title: 'Rotate PDF pages', summary: 'Turn all or selected PDF pages by 90, 180 or 270 degrees clockwise, adding to any existing rotation.', tags: ['rotate', 'scan', 'office'],
    params: [
      { id: 'angle', label: 'Rotate clockwise', kind: 'enum', default: '90', options: [{ value: '90', label: '90°' }, { value: '180', label: '180°' }, { value: '270', label: '270° (90° counter-clockwise)' }] },
      { id: 'pages', label: 'Pages (e.g. all, 1-3,5)', kind: 'string', default: 'all', required: true, maxLength: MAX_SPEC },
    ],
    run: async (f, p) => {
      const L = await lib(); const doc = await openPdf(L, f); const pages = doc.getPages();
      for (const k of new Set(parsePageRanges(p.pages, pages.length))) { const pg = pages[k - 1]; pg.setRotation(L.degrees((((pg.getRotation().angle || 0) + Number(p.angle)) % 360 + 360) % 360)); }
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-rotated', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { angle: '90', pages: '1,3' }, check: async (o) => same((await pageShapes(o)).map((s) => s[2]), [90, 0, 90]) },
      { input: fixture(THREE), params: { angle: '270' }, check: async (o) => same((await pageShapes(o)).map((s) => s[2]), [270, 270, 270]) },
    ] }),

  p({ id: 'pdf.info', slug: 'pdf-info', title: 'PDF info', summary: 'Show page count, page sizes in points and millimetres, version, metadata fields and whether the PDF is encrypted.', tags: ['inspect', 'metadata', 'audit'],
    output: 'text',
    run: async (f) => {
      const L = await lib(); const doc = await openPdf(L, f, { allowEncrypted: true });
      const head = new TextDecoder('latin1').decode(f.bytes.subarray(0, 16)).match(/^%PDF-(\d\.\d)/);
      const enc = doc.isEncrypted;
      const pages = doc.getPages(); const sizes = new Map();
      pages.forEach((pg, i) => { const g = geometry(pg); const key = `${fmtNum(g.vw)} × ${fmtNum(g.vh)} pt (${fmtNum(g.vw / PT_PER_MM)} × ${fmtNum(g.vh / PT_PER_MM)} mm)${paperName(g.vw, g.vh)}${g.rot ? `, rotated ${g.rot}°` : ''}`; if (!sizes.has(key)) sizes.set(key, []); sizes.get(key).push(i + 1); });
      const ranges = (list) => { const out = []; for (let i = 0; i < list.length; i++) { let j = i; while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++; out.push(i === j ? String(list[i]) : `${list[i]}-${list[j]}`); i = j; } return out.join(','); };
      const field = (fn) => enc ? 'Unknown (encrypted)' : safeStr(fn);
      let xmp = 'No'; try { xmp = doc.catalog.get(L.PDFName.of('Metadata')) ? 'Yes' : 'No'; } catch { xmp = 'Unknown'; }
      let fields = 'Unknown'; if (!enc) try { fields = String(doc.getForm().getFields().length); } catch { fields = 'Unknown'; }
      return [
        `File: ${short(f.name)}`, `Size: ${f.bytes.length} bytes`, `PDF version (header): ${head ? head[1] : 'Unknown'}`,
        `Encrypted: ${enc ? 'Yes (other River PDF tools will refuse this file)' : 'No'}`, `Pages: ${pages.length}`,
        'Page sizes (as displayed):', ...[...sizes].slice(0, 50).map(([k, v]) => `  ${k}: page${v.length === 1 ? '' : 's'} ${ranges(v)}`), ...(sizes.size > 50 ? [`  …and ${sizes.size - 50} more distinct sizes`] : []),
        `Title: ${field(() => doc.getTitle())}`, `Author: ${field(() => doc.getAuthor())}`, `Subject: ${field(() => doc.getSubject())}`, `Keywords: ${field(() => doc.getKeywords())}`,
        `Creator: ${field(() => doc.getCreator())}`, `Producer: ${field(() => doc.getProducer())}`,
        `Created: ${enc ? 'Unknown (encrypted)' : safeDate(() => doc.getCreationDate())}`, `Modified: ${enc ? 'Unknown (encrypted)' : safeDate(() => doc.getModificationDate())}`,
        `XMP metadata stream: ${xmp}`, `Form fields: ${fields}`,
      ].join('\n');
    },
    examples: [
      { input: fixture([[595.28, 841.89], [595.28, 841.89], [300, 200]], 'doc.pdf', { title: 'Quarterly notes' }), check: (o) => o.includes('Pages: 3') && o.includes('595.28 × 841.89 pt (210 × 297 mm) (A4): pages 1-2') && o.includes('300 × 200 pt (105.83 × 70.56 mm): page 3') && o.includes('Title: Quarterly notes') && o.includes('Created: 2020-01-02T03:04:05.000Z') && o.includes('Subject: Unknown') && o.includes('Encrypted: No') },
      { input: encrypted, check: (o) => o.includes('Encrypted: Yes') && o.includes('Title: Unknown (encrypted)') },
      { input: notPdf, error: 'INPUT' },
    ] }),

  p({ id: 'pdf.remove-metadata', slug: 'remove-pdf-metadata', title: 'Remove PDF metadata', summary: 'Clear the document info fields (title, author, dates, producer…), XMP metadata streams and the file ID from a PDF.', tags: ['privacy', 'metadata', 'clean'],
    run: async (f) => {
      const L = await lib(); const doc = await openPdf(L, f); const ctx = doc.context;
      const info = ctx.lookup(ctx.trailerInfo.Info);
      if (info instanceof L.PDFDict) for (const k of info.keys()) info.delete(k);
      const dropFrom = (dict) => { for (const key of ['Metadata', 'PieceInfo']) { const name = L.PDFName.of(key); const v = dict.get(name); if (!v) continue; if (v instanceof L.PDFRef) ctx.delete(v); dict.delete(name); } };
      dropFrom(doc.catalog);
      for (const pg of doc.getPages()) dropFrom(pg.node);
      ctx.trailerInfo.ID = undefined;
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-clean', 'pdf'));
    },
    examples: [
      { input: fixture(THREE, 'doc.pdf', { title: 'Secret plan' }), check: async (o) => { const s = new TextDecoder('latin1').decode(o.bytes); return !s.includes('Secret plan') && !s.includes('River fixture') && !s.includes('/CreationDate') && (await pageShapes(o)).length === 3; } },
    ] }),

  p({ id: 'pdf.set-metadata', slug: 'edit-pdf-metadata', title: 'Edit PDF metadata', summary: 'Set the title, author, subject and keywords stored in a PDF. Empty fields are left unchanged.', tags: ['metadata', 'seo', 'office'],
    params: [
      { id: 'title', label: 'Title', kind: 'string', default: '', maxLength: 500 },
      { id: 'author', label: 'Author', kind: 'string', default: '', maxLength: 500 },
      { id: 'subject', label: 'Subject', kind: 'string', default: '', maxLength: 1000 },
      { id: 'keywords', label: 'Keywords (comma-separated)', kind: 'string', default: '', maxLength: 1000 },
      { id: 'dropXmp', label: 'Remove old XMP metadata so readers show the new values', kind: 'bool', default: true },
    ],
    run: async (f, p) => {
      if (!p.title && !p.author && !p.subject && !p.keywords) fail('PARAM', 'Fill in at least one field to change.');
      const L = await lib(); const doc = await openPdf(L, f);
      if (p.title) doc.setTitle(p.title); if (p.author) doc.setAuthor(p.author); if (p.subject) doc.setSubject(p.subject);
      if (p.keywords) doc.setKeywords(p.keywords.split(',').map((k) => k.trim()).filter(Boolean));
      if (p.dropXmp) { const name = L.PDFName.of('Metadata'); const v = doc.catalog.get(name); if (v) { if (v instanceof L.PDFRef) doc.context.delete(v); doc.catalog.delete(name); } }
      return save(doc, f.name);
    },
    examples: [
      { input: fixture(THREE, 'doc.pdf'), params: { title: 'Annual report', author: 'Ana Reyes', keywords: 'report, 2024' }, check: async (o) => { const L = await lib(); const d = await L.PDFDocument.load(o.bytes, { updateMetadata: false }); return d.getTitle() === 'Annual report' && d.getAuthor() === 'Ana Reyes' && d.getKeywords() === 'report 2024' && d.getSubject() === undefined; } },
      { input: fixture(THREE), params: {}, error: 'PARAM' },
    ] }),

  p({ id: 'pdf.page-numbers', slug: 'add-pdf-page-numbers', title: 'Add page numbers to PDF', summary: 'Stamp page numbers on every page in Helvetica, choosing position, starting number, size and format.', tags: ['pages', 'stamp', 'office'],
    params: [
      { id: 'position', label: 'Position', kind: 'enum', default: 'bottom-center', options: ['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'].map((v) => ({ value: v, label: v.replace('-', ' ') })) },
      { id: 'format', label: 'Format', kind: 'enum', default: 'n', options: [{ value: 'n', label: '1' }, { value: 'page-n', label: 'Page 1' }, { value: 'n-of-total', label: '1 / 3' }, { value: 'page-n-of-total', label: 'Page 1 of 3' }] },
      { id: 'start', label: 'First number', kind: 'int', default: 1, min: 0, max: 100000 },
      { id: 'skipFirst', label: 'Skip the first page (cover)', kind: 'bool', default: false },
      { id: 'size', label: 'Font size (pt)', kind: 'int', default: 11, min: 4, max: 72 },
      { id: 'margin', label: 'Margin (pt)', kind: 'int', default: 24, min: 0, max: 300 },
    ],
    run: async (f, p) => {
      const L = await lib(); const doc = await openPdf(L, f); const font = await doc.embedFont(L.StandardFonts.Helvetica);
      const pages = doc.getPages(); const first = p.skipFirst ? 1 : 0; const total = p.start + pages.length - first - 1;
      pages.forEach((pg, i) => {
        if (i < first) return;
        const n = p.start + i - first;
        const label = { n: `${n}`, 'page-n': `Page ${n}`, 'n-of-total': `${n} / ${total}`, 'page-n-of-total': `Page ${n} of ${total}` }[p.format];
        const g = geometry(pg); const w = font.widthOfTextAtSize(label, p.size); const [v, h] = p.position.split('-');
        const vx = h === 'left' ? p.margin : h === 'right' ? g.vw - p.margin - w : (g.vw - w) / 2;
        const vy = v === 'top' ? g.vh - p.margin - p.size * 0.75 : p.margin;
        const at = toUser(g, vx, vy);
        pg.drawText(label, { x: at.x, y: at.y, size: p.size, font, color: L.rgb(0, 0, 0), rotate: L.degrees(g.rot) });
      });
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-numbered', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { format: 'page-n-of-total', start: 1 }, check: async (o) => (await pageShapes(o)).length === 3 && o.bytes.length > 1000 },
    ] }),

  p({ id: 'pdf.watermark', slug: 'pdf-text-watermark', title: 'Add text watermark to PDF', summary: 'Draw a diagonal or horizontal text watermark such as DRAFT across every page, with adjustable size and opacity.', tags: ['stamp', 'watermark', 'office'],
    params: [
      { id: 'text', label: 'Watermark text', kind: 'string', default: 'DRAFT', required: true, maxLength: 100 },
      { id: 'size', label: 'Font size (pt)', kind: 'int', default: 72, min: 8, max: 300 },
      { id: 'opacity', label: 'Opacity (%)', kind: 'int', default: 20, min: 1, max: 100 },
      { id: 'angle', label: 'Angle', kind: 'enum', default: '45', options: [{ value: '45', label: 'Diagonal (45°)' }, { value: '0', label: 'Horizontal' }, { value: '-45', label: 'Diagonal (−45°)' }] },
      { id: 'color', label: 'Colour', kind: 'enum', default: 'grey', options: [{ value: 'grey', label: 'Grey' }, { value: 'red', label: 'Red' }, { value: 'blue', label: 'Blue' }, { value: 'black', label: 'Black' }] },
      { id: 'pages', label: 'Pages (e.g. all, 1-3)', kind: 'string', default: 'all', required: true, maxLength: MAX_SPEC },
    ],
    run: async (f, p) => {
      const L = await lib(); const doc = await openPdf(L, f); const font = await doc.embedFont(L.StandardFonts.HelveticaBold);
      requireWinAnsi(font, p.text, 'Watermark text');
      const color = { grey: L.rgb(0.5, 0.5, 0.5), red: L.rgb(0.8, 0.1, 0.1), blue: L.rgb(0.1, 0.2, 0.8), black: L.rgb(0, 0, 0) }[p.color];
      const pages = doc.getPages(); const a = Number(p.angle) * Math.PI / 180;
      const w = font.widthOfTextAtSize(p.text, p.size), h = font.heightAtSize(p.size, { descender: false });
      for (const k of new Set(parsePageRanges(p.pages, pages.length))) {
        const pg = pages[k - 1]; const g = geometry(pg);
        // Centre the text box on the visible page: start = centre − R(a)·(w/2, h/2).
        const vx = g.vw / 2 - (Math.cos(a) * w / 2 - Math.sin(a) * h / 2), vy = g.vh / 2 - (Math.sin(a) * w / 2 + Math.cos(a) * h / 2);
        const at = toUser(g, vx, vy);
        pg.drawText(p.text, { x: at.x, y: at.y, size: p.size, font, color, opacity: p.opacity / 100, rotate: L.degrees(Number(p.angle) + g.rot) });
      }
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-watermarked', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { text: 'CONFIDENTIAL', size: 40 }, check: async (o) => (await pageShapes(o)).length === 3 && new TextDecoder('latin1').decode(o.bytes).includes('/ca 0.2') },
      { input: fixture(THREE), params: { text: '机密' }, error: 'INPUT' },
    ] }),

  p({ id: 'pdf.n-up', slug: 'pdf-2-up', title: 'Two pages per sheet (2-up)', summary: 'Place every two PDF pages side by side on one landscape sheet for printing handouts or saving paper.', tags: ['print', 'layout', 'handout'],
    params: [
      { id: 'sheet', label: 'Sheet size', kind: 'enum', default: 'a4', options: PAPER_OPTIONS },
      { id: 'margin', label: 'Margin (pt)', kind: 'int', default: 18, min: 0, max: 144 },
    ],
    run: async (f, p, ctx) => {
      const L = await lib(); const src = await openPdf(L, f); const pages = src.getPages();
      const out = await L.PDFDocument.create({ updateMetadata: false }); const [pw, ph] = PAPER[p.sheet]; const W = ph, H = pw;
      const m = p.margin; const slotW = (W - 3 * m) / 2, slotH = H - 2 * m;
      if (slotW <= 0 || slotH <= 0) fail('PARAM', 'The margin is too large for this sheet size.');
      for (let i = 0; i < pages.length; i += 2) {
        ctx.check(); const sheet = out.addPage([W, H]);
        for (let k = 0; k < 2 && i + k < pages.length; k++) {
          const g = geometry(pages[i + k]); const emb = await out.embedPage(pages[i + k], boundsOf(g));
          drawFitted(L, sheet, emb, g, { x: m + k * (slotW + m), y: m, w: slotW, h: slotH });
        }
      }
      return save(out, renameExt(f.name.replace(/\.pdf$/i, '') + '-2up', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { sheet: 'a4' }, check: async (o) => same(await pageShapes(o), [[842, 595, 0], [842, 595, 0]]) },
    ] }),

  p({ id: 'pdf.insert-blank', slug: 'insert-blank-pdf-pages', title: 'Insert blank PDF pages', summary: 'Add one or more blank pages at the start, end or after a chosen page, sized like the neighbouring page or a paper size.', tags: ['pages', 'print', 'office'],
    params: [
      { id: 'after', label: 'Insert after page (0 = at the start)', kind: 'int', default: 0, min: 0, max: MAX_PAGES },
      { id: 'count', label: 'Number of blank pages', kind: 'int', default: 1, min: 1, max: 100 },
      { id: 'size', label: 'Blank page size', kind: 'enum', default: 'neighbour', options: [{ value: 'neighbour', label: 'Same as neighbouring page' }, ...PAPER_OPTIONS] },
      { id: 'everyPage', label: 'Insert after every page instead (for notes or duplex)', kind: 'bool', default: false },
    ],
    run: async (f, p) => {
      const L = await lib(); const doc = await openPdf(L, f); const n = doc.getPageCount();
      if (!p.everyPage && p.after > n) fail('PARAM', `This PDF has ${n} pages; choose a number from 0 to ${n}.`);
      const added = p.everyPage ? n * p.count : p.count;
      if (n + added > MAX_PAGES) fail('LIMIT', `The result would have more than ${MAX_PAGES} pages.`);
      const sizeNear = (idx) => { if (p.size !== 'neighbour') return PAPER[p.size]; const { width, height } = doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, idx))).getSize(); return [width, height]; };
      if (p.everyPage) { for (let i = n; i >= 1; i--) { const s = sizeNear(i - 1); for (let c = 0; c < p.count; c++) doc.insertPage(i, s); } }
      else { const s = sizeNear(p.after === 0 ? 0 : p.after - 1); for (let c = 0; c < p.count; c++) doc.insertPage(p.after, s); }
      return save(doc, renameExt(f.name.replace(/\.pdf$/i, '') + '-blank-pages', 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { after: 1, count: 2 }, check: async (o) => same(await pageShapes(o), [[200, 300, 0], [200, 300, 0], [200, 300, 0], [400, 300, 0], [300, 300, 0]]) },
      { input: fixture(THREE), params: { everyPage: true, size: 'letter' }, check: async (o) => same((await pageShapes(o)).map((s) => s[0]), [200, 612, 400, 612, 300, 612]) },
      { input: fixture(THREE), params: { after: 9 }, error: 'PARAM' },
    ] }),

  p({ id: 'pdf.fit-paper', slug: 'resize-pdf-pages', title: 'Fit PDF pages to paper size', summary: 'Scale every page to fit A4, Letter or another paper size, centred and keeping proportions, for consistent printing.', tags: ['print', 'resize', 'scan'],
    params: [
      { id: 'paper', label: 'Paper size', kind: 'enum', default: 'a4', options: PAPER_OPTIONS },
      { id: 'orientation', label: 'Orientation', kind: 'enum', default: 'auto', options: [{ value: 'auto', label: 'Match each page' }, { value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }] },
      { id: 'margin', label: 'Margin (pt)', kind: 'int', default: 0, min: 0, max: 144 },
    ],
    run: async (f, p, ctx) => {
      const L = await lib(); const src = await openPdf(L, f); const out = await L.PDFDocument.create({ updateMetadata: false }); const [pw, ph] = PAPER[p.paper];
      for (const pg of src.getPages()) {
        ctx.check(); const g = geometry(pg);
        const land = p.orientation === 'landscape' || (p.orientation === 'auto' && g.vw > g.vh);
        const [W, H] = land ? [ph, pw] : [pw, ph];
        if (W - 2 * p.margin <= 0 || H - 2 * p.margin <= 0) fail('PARAM', 'The margin is too large for this paper size.');
        const sheet = out.addPage([W, H]); const emb = await out.embedPage(pg, boundsOf(g));
        drawFitted(L, sheet, emb, g, { x: p.margin, y: p.margin, w: W - 2 * p.margin, h: H - 2 * p.margin });
      }
      return save(out, renameExt(f.name.replace(/\.pdf$/i, '') + '-' + p.paper, 'pdf'));
    },
    examples: [
      { input: fixture(THREE), params: { paper: 'letter' }, check: async (o) => same(await pageShapes(o), [[612, 792, 0], [792, 612, 0], [612, 792, 0]]) },
    ] }),
];
