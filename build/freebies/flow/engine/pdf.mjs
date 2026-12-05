import { fail, limits } from './contracts.mjs';

/** @typedef {{jpeg: Blob, width: number, height: number}} PhotoPage */
/** @param {PhotoPage[]} pages */
export function assemblePdf(pages) {
  if (!pages.length || pages.length > limits.maxFiles) throw fail('PDF', 'Invalid page count.');
  const parts = [];
  const offsets = [0];
  let length = 0;
  // All strings below are ASCII. Raster data is passed as a binary Blob.
  function append(part) {
    length += typeof part === 'string' ? part.length : part.size;
    if (length > limits.maxOutputBytes) throw fail('OUTPUT_SIZE', 'Use fewer photos to stay under the 16 MiB output limit.');
    parts.push(part);
  }
  function object(number, ...body) {
    offsets[number] = length;
    append(number + ' 0 obj\n');
    for (const part of body) append(part);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  pages.forEach(({ jpeg, width, height }, index) => {
    if (!(jpeg instanceof Blob) || jpeg.type !== 'image/jpeg' || !jpeg.size ||
      ![width, height].every((v) => Number.isInteger(v) && v >= 1 && v <= limits.maxOutputEdge)) {
      throw fail('PDF', 'A prepared photo is invalid.');
    }
    const id = 3 + index * 3;
    const scale = Math.min((595.28 - 48) / width, (841.89 - 48) / height);
    const w = width * scale, h = height * scale;
    const numbers = [w, 0, 0, h, (595.28 - w) / 2, (841.89 - h) / 2].map((v) => v.toFixed(4)).join(' ');
    const draw = `q\n${numbers} cm\n/Photo Do\nQ\n`;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Photo ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    object(id + 1, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`, jpeg, '\nendstream');
    object(id + 2, `<< /Length ${draw.length} >>\nstream\n${draw}endstream`);
  });
  const start = length;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** Check the serialized trailer and every object offset without copying the image streams. */
export async function verifyPdf(pdf, pageCount) {
  const invalid = () => fail('PDF_VERIFY', 'The exported PDF failed verification. Try preparing the photos again.');
  if (pdf.type !== 'application/pdf' || pdf.size > limits.maxOutputBytes) throw invalid();
  const trailer = await pdf.slice(-2048).text();
  const start = /startxref\n(\d+)\n%%EOF\n$/.exec(trailer);
  if (!start) throw invalid();
  const offset = Number(start[1]);
  if (!Number.isSafeInteger(offset) || offset <= 0 || pdf.size - offset > 2048) throw invalid();
  const lines = (await pdf.slice(offset).text()).split('\n');
  const count = 3 + pageCount * 3;
  if (lines[0] !== 'xref' || lines[1] !== '0 ' + count || lines[2] !== '0000000000 65535 f ') throw invalid();
  let last = 0;
  for (let object = 1; object < count; object++) {
    const entry = /^(\d{10}) 00000 n $/.exec(lines[object + 2]);
    if (!entry) throw invalid();
    const position = Number(entry[1]);
    const prefix = object + ' 0 obj\n';
    if (position <= last || position >= offset || await pdf.slice(position, position + prefix.length).text() !== prefix) throw invalid();
    last = position;
  }
  return pdf;
}
