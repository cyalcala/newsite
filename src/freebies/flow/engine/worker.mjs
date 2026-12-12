import { validateSelection, fit, inspect, limits, fail, submissionPreset } from './contracts.mjs';
import { assemblePdf, verifyPdf } from './pdf.mjs';

async function inspectFile(file) {
  const header = inspect(new Uint8Array(await file.arrayBuffer()));
  if (file.type && file.type !== header.mime) throw fail('FORMAT', 'The photo contents and its file type disagree.');
  return file;
}

async function render(file) {
  const bitmap = await createImageBitmap(file);
  let canvas;
  try {
    const { width, height } = fit(bitmap.width, bitmap.height);
    canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw fail('UNSUPPORTED', 'This browser cannot prepare photo pages.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.84 });
    if (jpeg.type !== 'image/jpeg') throw fail('UNSUPPORTED', 'This browser cannot encode a JPEG.');
    const check = inspect(new Uint8Array(await jpeg.arrayBuffer()));
    if (check.width !== width || check.height !== height) throw fail('ENCODING', 'The prepared photo could not be verified.');
    return { width, height, jpeg };
  } finally {
    bitmap.close();
    if (canvas) canvas.width = canvas.height = 1;
  }
}

const perPhoto = new Map([['photo.inspect.v1', inspectFile], ['photo.render.v1', render]]);
const collectors = new Map([['pdf.assemble.v1', assemblePdf]]);

self.onmessage = async ({ data: files }) => {
  try {
    validateSelection(files);
    if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') {
      throw fail('UNSUPPORTED', 'This browser needs support for local image processing. Try an updated browser.');
    }
    const pages = [];
    let size = 0;
    for (const file of files) {
      let page = file;
      for (const operation of submissionPreset.each) {
        page = await perPhoto.get(operation)(page);
      }
      size += page.jpeg.size;
      if (size > limits.maxOutputBytes) throw fail('OUTPUT_SIZE', 'Try fewer photos to fit the output limit.');
      pages.push(page);
      self.postMessage({ kind: 'progress', completed: pages.length, total: files.length });
    }
    const pdf = collectors.get(submissionPreset.collect)(pages);
    await verifyPdf(pdf, pages.length);
    self.postMessage({ kind: 'done', result: { pages, pdf } });
  } catch (err) {
    self.postMessage({
      kind: 'error', code: typeof err.code === 'string' ? err.code : 'DECODE',
      message: typeof err.code === 'string' ? err.message : 'This photo could not be decoded. Try exporting it again as JPEG or PNG.'
    });
  }
};
