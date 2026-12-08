import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import manifest from '../../../src/freebies/flow/engine/capabilities.mjs';
import { fit, inspect, limits, validatePreset, validateSelection, submissionPreset } from '../../../src/freebies/flow/engine/contracts.mjs';
import { assemblePdf, verifyPdf } from '../../../src/freebies/flow/engine/pdf.mjs';

test('capabilities.mjs stays identical to published capabilities.json', () => {
  const published = JSON.parse(readFileSync(new URL('../../../src/freebies/flow/engine/capabilities.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest, published);
});

test('fit never enlarges, exceeds 1600 pixels, or changes an already fitted image', () => {
  for (let width = 1; width < 4840; width += 117) {
    for (let height = 1; height < 3100; height += 109) {
      const fitted = fit(width, height);
      assert.ok(fitted.width > 0 && fitted.width <= Math.min(width, limits.maxOutputEdge));
      assert.ok(fitted.height > 0 && fitted.height <= Math.min(height, limits.maxOutputEdge));
      assert.deepEqual(fit(fitted.width, fitted.height), fitted);
    }
  }
  for (const size of [[0, 1], [1, NaN], [16001, 1000], [17000, 1]]) {
    assert.throws(() => fit(...size), { code: 'DIMENSIONS' });
  }
});

test('pipeline edges and terminal type are checked before work starts', () => {
  validatePreset(submissionPreset);
  for (const each of [[], ['network'], ['photo.render.v1'], ['photo.inspect.v1', 'photo.inspect.v1']]) {
    assert.throws(() => validatePreset({ each, collect: submissionPreset.collect }), { code: 'PRESET' });
  }
  assert.throws(() => validatePreset({ ...submissionPreset, collect: 'fetch' }), { code: 'PRESET' });
});

test('batch limits are checked prior to reading any photo', () => {
  const small = new Blob(['image']);
  assert.doesNotThrow(() => validateSelection([small]));
  assert.throws(() => validateSelection(Array(9).fill(small)), { code: 'FILE_COUNT' });
  assert.throws(() => validateSelection([new Blob([])]), { code: 'FILE_SIZE' });
  const full = new Blob([new Uint8Array(limits.maxFileBytes)]);
  assert.throws(() => validateSelection([full, full, full, small]), { code: 'BATCH_SIZE' });
});

test('non-image and incomplete headers produce a recoverable error', () => {
  for (const sample of [[], [255, 216, 255], [60, 115, 118, 103, 62], [255, 216, 255, 192, 0, 9, 8]]) {
    assert.throws(() => inspect(Uint8Array.from(sample)), { code: 'FORMAT' });
  }
});

test('PDF object offsets account for binary JPEG bytes and page order', async () => {
  const jpeg = new Blob([Uint8Array.from([0xff, 0xd8, 0x80, 0xff, 0xd9])], { type: 'image/jpeg' });
  const pdf = assemblePdf([{ jpeg, width: 10, height: 20 }, { jpeg, width: 20, height: 10 }]);
  await verifyPdf(pdf, 2);
  await assert.rejects(verifyPdf(pdf, 1), { code: 'PDF_VERIFY' });
  const doc = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  assert.match(doc, /\/Kids \[3 0 R 6 0 R\]/);
  const offset = Number(doc.match(/startxref\n(\d+)/)[1]);
  assert.equal(doc.substring(offset, offset + 4), 'xref');
  for (const [i, match] of [...doc.matchAll(/^(\d{10}) 00000 n /gm)].entries()) {
    assert.ok(doc.slice(Number(match[1])).startsWith((i + 1) + ' 0 obj\n'));
  }
  assert.throws(() => assemblePdf([{ jpeg, width: 0, height: 10 }]), { code: 'PDF' });
});
