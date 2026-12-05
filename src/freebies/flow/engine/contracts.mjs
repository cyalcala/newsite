import manifest from './capabilities.json' with { type: 'json' };

export const submissionPreset = Object.freeze({
  each: Object.freeze([...manifest.preset.each]),
  collect: manifest.preset.collect,
});

export const limits = Object.freeze(manifest.limits);

export function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

/** Validate the typed edges of the supported map-then-collect pipeline. */
export function validatePreset(preset) {
  const operations = new Map(manifest.operations.map((operation) => [operation.id, operation]));
  if (!preset || !Array.isArray(preset.each) || preset.each.length > operations.size) {
    throw fail('PRESET', 'This photo workflow version is unsupported.');
  }
  let type = 'selected-photo';
  for (const id of preset.each) {
    const operation = operations.get(id);
    if (!operation || operation.input !== type) throw fail('PRESET', 'Incompatible photo workflow steps.');
    type = operation.output;
  }
  const collect = operations.get(preset.collect);
  if (!collect || collect.input !== type + '[]' || collect.output !== 'application/pdf') {
    throw fail('PRESET', 'The workflow cannot produce a PDF.');
  }
}
validatePreset(submissionPreset);

export function validateSelection(files) {
  if (!Array.isArray(files) || files.length < 1 || files.length > limits.maxFiles) {
    throw fail('FILE_COUNT', 'Choose between one and eight photos.');
  }
  let bytes = 0;
  for (const file of files) {
    if (!(file instanceof Blob) || !file.size || file.size > limits.maxFileBytes) {
      throw fail('FILE_SIZE', 'Each photo must contain data and be 8 MiB or smaller.');
    }
    bytes += file.size;
  }
  if (bytes > limits.maxTotalBytes) throw fail('BATCH_SIZE', 'Choose 24 MiB of photos or less.');
}

export function fit(width, height) {
  if (![width, height].every((n) => Number.isSafeInteger(n) && n > 0 && n <= limits.maxInputEdge)
    || width * height > limits.maxPixels) throw fail('DIMENSIONS', 'Choose a photo at most 16,384 pixels per edge and at most 16 megapixels.');
  const scale = Math.min(1, limits.maxOutputEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const badImage = () => fail('FORMAT', 'Choose a complete JPEG or static PNG photo.');
export function inspect(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width, height, mime;
  if (bytes.length >= 33 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) throw badImage();
    mime = 'image/png';
    width = view.getUint32(16);
    height = view.getUint32(20);
    let hasData = false;
    for (let pos = 33; pos + 12 <= bytes.length;) {
      const size = view.getUint32(pos);
      const kind = view.getUint32(pos + 4);
      if (size > bytes.length - pos - 12) throw badImage();
      if (kind === 0x6163544c) throw fail('ANIMATION', 'Choose a still image from the animation.');
      if (kind === 0x49444154) hasData = true;
      pos += size + 12;
      if (kind === 0x49454e44) break;
    }
    if (!hasData) throw badImage();
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    mime = 'image/jpeg';
    for (let pos = 2; pos + 3 < bytes.length;) {
      if (bytes[pos++] !== 0xff) throw badImage();
      while (bytes[pos] === 0xff) pos++;
      if (pos + 3 > bytes.length) throw badImage();
      const marker = bytes[pos++];
      if (marker === 0xda || marker === 0xd9) break;
      const size = view.getUint16(pos);
      if (size < 2 || pos + size > bytes.length) throw badImage();
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        if (size < 8 || width !== undefined) throw badImage();
        height = view.getUint16(pos + 3);
        width = view.getUint16(pos + 5);
      }
      pos += size;
    }
    if (!width) throw badImage();
  } else throw badImage();
  fit(width, height);
  return { width, height, mime };
}
