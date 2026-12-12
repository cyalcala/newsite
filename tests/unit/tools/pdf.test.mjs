// Focused tests for the PDF ops module: page-range parsing, rotation geometry, encryption refusal,
// metadata removal, limits, lazy loading and (when available) independent validation with qpdf/pdfinfo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import { tools, parsePageRanges, toUser, makeFixturePdf, makeEncryptedFixture, pageShapes, MAX_PAGES } from '../../../src/freebies/tools/engine/ops/pdf.mjs';
import { execute, file } from '../../../src/freebies/tools/engine/core.mjs';

const tool = (id) => tools.find((t) => t.id === id);
const pdf = async (sizes, name = 'in.pdf', opts) => file(name, 'application/pdf', await makeFixturePdf(sizes, opts));
const code = async (p, c) => assert.rejects(p, (e) => e.code === c);

test('parsePageRanges: valid forms', () => {
  assert.deepEqual(parsePageRanges('1-3,5,8-', 10), [1, 2, 3, 5, 8, 9, 10]);
  assert.deepEqual(parsePageRanges(' 2 - 4 ; 1 ', 5), [2, 3, 4, 1]);
  assert.deepEqual(parsePageRanges('-2', 5), [1, 2]);
  assert.deepEqual(parsePageRanges('5-3', 5), [5, 4, 3]);
  assert.deepEqual(parsePageRanges('last,1', 4), [4, 1]);
  assert.deepEqual(parsePageRanges('ALL', 3), [1, 2, 3]);
  assert.deepEqual(parsePageRanges('2,2', 3), [2, 2]);
  assert.deepEqual(parsePageRanges('1,,3,', 3), [1, 3]);
});

test('parsePageRanges: invalid input is an INPUT error', () => {
  for (const spec of ['', '  ', '0', '4', '1-4', 'a', '1--2', '1-2-3', '-', '1.5', '1e2', ',', 'x'.repeat(3000), '9999999']) {
    assert.throws(() => parsePageRanges(spec, 3), (e) => e.code === 'INPUT', JSON.stringify(spec.slice(0, 20)));
  }
  assert.throws(() => parsePageRanges('1', 0), (e) => e.code === 'INPUT');
  assert.throws(() => parsePageRanges(Array(6000).fill('1-2').join(','), 2), (e) => e.code === 'INPUT', 'selection bound');
});

test('toUser maps visual corners of rotated pages onto the right user-space corners', () => {
  const box = { x: 10, y: 20, width: 200, height: 300 };
  // Visual bottom-left (0,0) should land on the corner a viewer shows bottom-left after rotation.
  assert.deepEqual(toUser({ box, rot: 0 }, 0, 0), { x: 10, y: 20 });
  assert.deepEqual(toUser({ box, rot: 90 }, 0, 0), { x: 210, y: 20 });   // 90° cw: user bottom-right is displayed bottom-left
  assert.deepEqual(toUser({ box, rot: 180 }, 0, 0), { x: 210, y: 320 });
  assert.deepEqual(toUser({ box, rot: 270 }, 0, 0), { x: 10, y: 320 });
  // Visual top-right of a 90° page (visual size 300 × 200) is user top-left.
  assert.deepEqual(toUser({ box, rot: 90 }, 300, 200), { x: 10, y: 320 });
});

test('every editing tool refuses encrypted PDFs with UNSUPPORTED; info reports them', async () => {
  const locked = file('locked.pdf', 'application/pdf', makeEncryptedFixture());
  for (const t of tools) {
    if (t.id === 'pdf.info') continue;
    const input = t.input === 'pdf[]' ? [await pdf([[100, 100]]), locked] : locked;
    const params = t.id === 'pdf.set-metadata' ? { title: 'x' } : t.id === 'pdf.reorder-pages' ? { order: '1' } : {};
    await code(execute(t, input, params), 'UNSUPPORTED');
  }
  const info = await execute(tool('pdf.info'), locked, {});
  assert.match(info, /Encrypted: Yes/);
});

test('remove metadata deletes Info fields, XMP streams and the file ID', async () => {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage([100, 100]); doc.setTitle('Top secret'); doc.setAuthor('Mallory');
  const xmp = doc.context.stream('<x:xmpmeta>Top secret XMP</x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(xmp));
  const bytes = await doc.save({ useObjectStreams: false });
  assert.ok(Buffer.from(bytes).includes('Top secret XMP'));
  const out = await execute(tool('pdf.remove-metadata'), file('m.pdf', 'application/pdf', bytes), {});
  const s = Buffer.from(out.bytes).toString('latin1');
  assert.ok(!s.includes('Top secret') && !s.includes('Mallory') && !s.includes('/Metadata') && !s.includes('/ID'));
  const back = await PDFDocument.load(out.bytes);
  assert.equal(back.getPageCount(), 1);
  assert.equal(back.getTitle(), undefined);
});

test('set metadata replaces stale XMP by default and keeps other fields', async () => {
  const input = await pdf([[100, 100]], 'doc.pdf', { title: 'Old' });
  const out = await execute(tool('pdf.set-metadata'), input, { subject: 'New subject' });
  const d = await PDFDocument.load(out.bytes, { updateMetadata: false });
  assert.equal(d.getTitle(), 'Old');
  assert.equal(d.getSubject(), 'New subject');
  assert.equal(out.name, 'doc.pdf');
});

test('rotation-aware layout: fit-paper and 2-up honour /Rotate', async () => {
  const doc = await PDFDocument.load(await makeFixturePdf([[200, 300], [200, 300], [200, 300]]), { updateMetadata: false });
  doc.getPage(0).setRotation(degrees(90));
  const input = file('r.pdf', 'application/pdf', await doc.save());
  const fitted = await execute(tool('pdf.fit-paper'), input, { paper: 'a4' });
  assert.deepEqual(await pageShapes(fitted), [[842, 595, 0], [595, 842, 0], [595, 842, 0]]);
  const two = await execute(tool('pdf.n-up'), input, { sheet: 'letter' });
  assert.deepEqual(await pageShapes(two), [[792, 612, 0], [792, 612, 0]]);
  const info = await execute(tool('pdf.info'), input, {});
  assert.match(info, /300 × 200 pt .*rotated 90°: page 1/);
  const numbered = await execute(tool('pdf.page-numbers'), input, { position: 'top-right' });
  assert.equal((await pageShapes(numbered))[0][2], 90);
});

test('reorder keeps document metadata (in-place reordering)', async () => {
  const out = await execute(tool('pdf.reorder-pages'), await pdf([[100, 100], [200, 200]], 'd.pdf', { title: 'Kept' }), { mode: 'reverse' });
  const d = await PDFDocument.load(out.bytes, { updateMetadata: false });
  assert.equal(d.getTitle(), 'Kept');
  assert.deepEqual(d.getPages().map((p) => p.getWidth()), [200, 100]);
});

test('outputs are byte-identical across runs (deterministic)', async () => {
  for (const id of ['pdf.merge', 'pdf.watermark', 'pdf.page-numbers', 'pdf.n-up', 'pdf.fit-paper']) {
    const mk = async () => (id === 'pdf.merge' ? [await pdf([[100, 100]]), await pdf([[200, 100]])] : await pdf([[100, 150], [200, 100]]));
    const a = await execute(tool(id), await mk(), {}); const b = await execute(tool(id), await mk(), {});
    assert.deepEqual(a.bytes, b.bytes, id);
  }
});

test(`page limit: more than ${MAX_PAGES} pages is a LIMIT error`, async () => {
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (let i = 0; i <= MAX_PAGES; i++) doc.addPage([10, 10]);
  await code(execute(tool('pdf.rotate'), file('big.pdf', 'application/pdf', await doc.save()), {}), 'LIMIT');
});

test('malformed and non-PDF inputs', async () => {
  await code(execute(tool('pdf.split'), file('x.pdf', 'application/pdf', new TextEncoder().encode('%PDF-1.7\n%%EOF')), {}), 'INPUT');
  await code(execute(tool('pdf.split'), file('x.txt', 'text/plain', new TextEncoder().encode('hello')), {}), 'INPUT');
  await code(execute(tool('pdf.merge'), [await pdf([[100, 100]])], {}), 'INPUT');
  await code(execute(tool('pdf.delete-pages'), await pdf([[100, 100]]), { pages: '1' }), 'INPUT');
});

test('pdf-lib is loaded lazily (no static import in the module)', () => {
  const src = readFileSync(new URL('../../../src/freebies/tools/engine/ops/pdf.mjs', import.meta.url), 'utf8');
  assert.ok(!/^import .*pdf-lib/m.test(src));
  assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|eval\(|new Function/.test(src));
});

const checker = ['qpdf', 'pdfinfo'].find((bin) => spawnSync(bin, [bin === 'pdfinfo' ? '-v' : '--version'], { stdio: 'ignore' }).status === 0);
test('independent validation with qpdf/pdfinfo', { skip: checker ? false : 'qpdf and pdfinfo are not installed on PATH; skipped (no system packages are installed by tests)' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'river-pdf-'));
  try {
    const input = await pdf([[200, 300], [400, 300], [300, 300]]);
    const outs = [
      await execute(tool('pdf.merge'), [input, input], {}), await execute(tool('pdf.extract-pages'), input, { pages: '3,1' }),
      await execute(tool('pdf.watermark'), input, {}), await execute(tool('pdf.n-up'), input, {}), await execute(tool('pdf.remove-metadata'), input, {}),
      ...(await execute(tool('pdf.split'), input, {})),
    ];
    for (const [i, o] of outs.entries()) {
      const path = join(dir, `${i}.pdf`); writeFileSync(path, o.bytes);
      const r = checker === 'qpdf' ? spawnSync('qpdf', ['--check', path], { encoding: 'utf8' }) : spawnSync('pdfinfo', [path], { encoding: 'utf8' });
      assert.equal(r.status, 0, `${checker} rejected output ${i}: ${r.stderr || r.stdout}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
