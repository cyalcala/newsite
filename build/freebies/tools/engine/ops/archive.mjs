// ZIP archives and file inspection. Pure module: bytes in, bytes out. Compression uses the
// platform CompressionStream('deflate-raw') which exists in Node 22 and modern browsers.
import { defineTool, fail, file, safeName, sniff, formatBytes, utf8 } from '../core.mjs';

const t = (spec) => defineTool({ category: 'files', version: 1, permissions: ['read-selected-files', 'local-memory'], deterministic: true, runtime: 'any', ...spec });

// ---------------------------------------------------------------------------------------
// CRC-32 (IEEE 802.3, reflected, polynomial 0xEDB88320). Own copy to avoid module coupling.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------------------------------
// Streams helpers (bounded).

async function collect(readable, max, onOverflow) {
  const reader = readable.getReader();
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > max) { try { await reader.cancel(); } catch { /* ignore */ } onOverflow(); }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

function pump(stream, data) {
  const writer = stream.writable.getWriter();
  writer.write(data).catch(() => {});
  writer.close().catch(() => {});
  return stream.readable;
}

async function deflateRaw(data) {
  if (typeof CompressionStream !== 'function') fail('UNSUPPORTED', 'This browser cannot compress files. Turn compression off or update the browser.');
  return collect(pump(new CompressionStream('deflate-raw'), data), Number.MAX_SAFE_INTEGER, () => {});
}

async function inflateRaw(data, expected) {
  if (typeof DecompressionStream !== 'function') fail('UNSUPPORTED', 'This browser cannot decompress ZIP entries. Update the browser and try again.');
  let out;
  try {
    out = await collect(pump(new DecompressionStream('deflate-raw'), data), expected, () => fail('LIMIT', 'A ZIP entry is larger than its header says. The archive may be a decompression bomb.'));
  } catch (e) {
    if (e && e.code) throw e;
    fail('INPUT', 'A compressed entry in this ZIP is damaged.');
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// ZIP writer

const DOS_TIME = 0;          // 00:00:00
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01, fixed for reproducible archives
const MAX_U32 = 0xffffffff;

/** Make a list of names unique (case-insensitively) by adding " (2)", " (3)" before the extension. */
export function dedupeNames(names) {
  const seen = new Set();
  return names.map((raw) => {
    const name = safeName(raw, 'file');
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let candidate = name;
    for (let k = 2; seen.has(candidate.toLowerCase()); k++) candidate = `${base} (${k})${ext}`;
    seen.add(candidate.toLowerCase());
    return candidate;
  });
}

/**
 * Build a ZIP archive. `files` are `{ name, bytes }`. With `deflate`, each entry is
 * compressed and stored instead whenever compression would not make it smaller.
 * Timestamps are fixed (1980-01-01) so identical inputs give identical archives.
 */
export async function writeZip(files, { deflate = false } = {}) {
  if (!Array.isArray(files) || files.length === 0) fail('INPUT', 'Choose at least one file to zip.');
  if (files.length > 65535) fail('LIMIT', 'ZIP files without ZIP64 hold at most 65,535 entries.');
  const names = dedupeNames(files.map((f) => f.name));
  const parts = [];
  const central = [];
  let offset = 0;
  for (let i = 0; i < files.length; i++) {
    const data = files[i].bytes;
    if (!(data instanceof Uint8Array)) fail('INPUT', 'Every item must be a file.');
    if (data.length > MAX_U32) fail('LIMIT', 'Files over 4 GiB need ZIP64, which is not supported.');
    const nameBytes = utf8.encode(names[i]);
    const crc = crc32(data);
    let method = 0, stored = data;
    if (deflate && data.length > 0) {
      const packed = await deflateRaw(data);
      if (packed.length < data.length) { method = 8; stored = packed; }
    }
    const version = method === 8 ? 20 : 10;
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, version, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true); lv.setUint16(10, DOS_TIME, true); lv.setUint16(12, DOS_DATE, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, stored.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true); lv.setUint16(28, 0, true); local.set(nameBytes, 30);
    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, version, true); cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true); cv.setUint16(12, DOS_TIME, true); cv.setUint16(14, DOS_DATE, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, stored.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true); cen.set(nameBytes, 46);
    parts.push(local, stored); central.push(cen);
    offset += local.length + stored.length;
    if (offset > MAX_U32) fail('LIMIT', 'Archives over 4 GiB need ZIP64, which is not supported.');
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  if (offset + cdSize + 22 > MAX_U32) fail('LIMIT', 'Archives over 4 GiB need ZIP64, which is not supported.');
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let o = 0;
  for (const p of [...parts, ...central, end]) { out.set(p, o); o += p.length; }
  return out;
}

// ---------------------------------------------------------------------------------------
// ZIP reader

export const ZIP_LIMITS = Object.freeze({ maxEntries: 1000, maxTotal: 256 * 1024 * 1024, maxRatio: 200 });

const bad = () => fail('INPUT', 'This is not a readable ZIP file, or it is damaged.');

function decodeName(raw, utf8Flag) {
  if (!utf8Flag) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { /* fall through to Latin-1 */ }
    return Array.from(raw, (c) => String.fromCharCode(c)).join('');
  }
  return new TextDecoder('utf-8').decode(raw);
}

/** Parse the central directory without decompressing anything. */
export function listZip(bytes, { maxEntries = ZIP_LIMITS.maxEntries } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22) bad();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22, stop = Math.max(0, bytes.length - 22 - 65535); i >= stop; i--) {
    if (v.getUint32(i, true) === 0x06054b50 && i + 22 + v.getUint16(i + 20, true) <= bytes.length) { eocd = i; break; }
  }
  if (eocd < 0) bad();
  const disk = v.getUint16(eocd + 4, true), cdDisk = v.getUint16(eocd + 6, true);
  const count = v.getUint16(eocd + 10, true);
  const cdSize = v.getUint32(eocd + 12, true), cdOffset = v.getUint32(eocd + 16, true);
  if (count === 0xffff || cdSize === MAX_U32 || cdOffset === MAX_U32) fail('UNSUPPORTED', 'ZIP64 archives are not supported. Re-create the archive with a standard ZIP tool.');
  if (disk !== 0 || cdDisk !== 0) fail('UNSUPPORTED', 'Split (multi-part) ZIP archives are not supported.');
  if (count > maxEntries) fail('LIMIT', `This archive has more than ${maxEntries} entries.`);
  if (cdOffset + cdSize > eocd) bad();
  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > eocd || v.getUint32(p, true) !== 0x02014b50) bad();
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true), compressed = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const localOffset = v.getUint32(p + 42, true);
    if (p + 46 + nameLen + extraLen + commentLen > eocd) bad();
    const name = decodeName(bytes.subarray(p + 46, p + 46 + nameLen), (flags & 0x0800) !== 0);
    if (compressed === MAX_U32 || size === MAX_U32 || localOffset === MAX_U32) fail('UNSUPPORTED', 'ZIP64 archives are not supported. Re-create the archive with a standard ZIP tool.');
    entries.push({ name, flags, method, crc, compressed, size, localOffset, encrypted: (flags & 1) !== 0, directory: name.endsWith('/') || name.endsWith('\\') });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Reduce an archive path to a safe flat file name (defeats zip-slip: "..", absolute paths, backslashes). */
export function safeEntryName(path) {
  const segs = String(path).replace(/\\/g, '/').split('/').filter((s) => s && s !== '.' && s !== '..');
  return segs.length ? safeName(segs[segs.length - 1], '') : '';
}

const METHOD_NAMES = { 0: 'store', 8: 'deflate', 9: 'deflate64', 12: 'bzip2', 14: 'lzma', 93: 'zstd', 95: 'xz', 99: 'aes' };
const methodName = (m) => METHOD_NAMES[m] || `method ${m}`;
const skipEntry = (e) => e.directory || /(^|\/)__MACOSX\//.test(e.name) || /(^|\/)\.DS_Store$/.test(e.name);

/**
 * Extract every file entry into a flat list of `{ name, bytes }`. Rejects encryption and
 * unsupported methods, verifies CRCs, and bounds total size and compression ratio.
 */
export async function readZip(bytes, { maxEntries = ZIP_LIMITS.maxEntries, maxTotal = ZIP_LIMITS.maxTotal, maxRatio = ZIP_LIMITS.maxRatio, check } = {}) {
  const entries = listZip(bytes, { maxEntries }).filter((e) => !skipEntry(e));
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let total = 0, totalCompressed = 0;
  for (const e of entries) {
    if (e.encrypted) fail('UNSUPPORTED', 'Password-protected ZIP entries are not supported.');
    if (e.method !== 0 && e.method !== 8) fail('UNSUPPORTED', `This ZIP uses ${methodName(e.method)} compression; only store and deflate are supported.`);
    if (e.method === 0 && e.compressed !== e.size) bad();
    total += e.size; totalCompressed += e.compressed;
    if (e.size > 1024 * 1024 && e.size / Math.max(1, e.compressed) > maxRatio) fail('LIMIT', `An entry expands more than ${maxRatio}:1. The archive may be a decompression bomb.`);
  }
  if (total > maxTotal) fail('LIMIT', `The archive would expand to more than ${formatBytes(maxTotal)}.`);
  if (total > 1024 * 1024 && total / Math.max(1, totalCompressed) > maxRatio) fail('LIMIT', `The archive expands more than ${maxRatio}:1. It may be a decompression bomb.`);
  const out = [];
  const names = [];
  for (const e of entries) {
    check?.();
    const lo = e.localOffset;
    if (lo + 30 > bytes.length || v.getUint32(lo, true) !== 0x04034b50) bad();
    const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true);
    if (start + e.compressed > bytes.length) bad();
    const raw = bytes.subarray(start, start + e.compressed);
    const data = e.method === 0 ? raw.slice() : await inflateRaw(raw, e.size);
    if (data.length !== e.size) bad();
    if (crc32(data) !== e.crc) fail('INPUT', `The entry ${safeEntryName(e.name) || 'in this ZIP'} failed its checksum. The archive is damaged.`);
    const name = safeEntryName(e.name);
    if (!name) continue;
    names.push(name);
    out.push({ name, bytes: data });
  }
  const unique = dedupeNames(names);
  return out.map((f, i) => ({ name: unique[i], bytes: f.bytes }));
}

// ---------------------------------------------------------------------------------------
// File type detection (signature based, honest about what is unknown).

const asciiAt = (b, i, s) => { if (i + s.length > b.length) return false; for (let k = 0; k < s.length; k++) if (b[i + k] !== s.charCodeAt(k)) return false; return true; };
const bytesAt = (b, i, ...xs) => xs.every((x, k) => b[i + k] === x);

/** Describe a file by its leading bytes. Returns { label, mime, ext }. */
export function detectType(b) {
  if (b.length === 0) return { label: 'Empty file', mime: 'application/octet-stream', ext: '' };
  if (asciiAt(b, 0, 'PK\x03\x04') || asciiAt(b, 0, 'PK\x05\x06')) {
    if (asciiAt(b, 30, 'mimetypeapplication/epub+zip')) return { label: 'EPUB e-book (ZIP container)', mime: 'application/epub+zip', ext: 'epub' };
    let names = [];
    try { names = listZip(b, { maxEntries: 65535 }).map((e) => e.name); } catch { /* not a full ZIP */ }
    if (names.some((n) => n.startsWith('word/'))) return { label: 'Word document (DOCX)', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' };
    if (names.some((n) => n.startsWith('xl/'))) return { label: 'Excel workbook (XLSX)', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' };
    if (names.some((n) => n.startsWith('ppt/'))) return { label: 'PowerPoint presentation (PPTX)', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' };
    return { label: 'ZIP archive', mime: 'application/zip', ext: 'zip' };
  }
  const table = [
    [() => bytesAt(b, 0, 0x89, 0x50, 0x4e, 0x47), 'PNG image', 'image/png', 'png'],
    [() => bytesAt(b, 0, 0xff, 0xd8, 0xff), 'JPEG image', 'image/jpeg', 'jpg'],
    [() => asciiAt(b, 0, 'RIFF') && asciiAt(b, 8, 'WEBP'), 'WebP image', 'image/webp', 'webp'],
    [() => asciiAt(b, 0, 'GIF8'), 'GIF image', 'image/gif', 'gif'],
    [() => asciiAt(b, 4, 'ftypavif') || asciiAt(b, 4, 'ftypavis'), 'AVIF image', 'image/avif', 'avif'],
    [() => asciiAt(b, 4, 'ftypheic') || asciiAt(b, 4, 'ftypheix') || asciiAt(b, 4, 'ftypmif1'), 'HEIF/HEIC image', 'image/heic', 'heic'],
    [() => asciiAt(b, 4, 'ftypqt'), 'QuickTime video', 'video/quicktime', 'mov'],
    [() => asciiAt(b, 4, 'ftypM4A'), 'MPEG-4 audio', 'audio/mp4', 'm4a'],
    [() => asciiAt(b, 4, 'ftyp'), 'MPEG-4 media', 'video/mp4', 'mp4'],
    [() => bytesAt(b, 0, 0x1a, 0x45, 0xdf, 0xa3), 'Matroska/WebM media', 'video/webm', 'webm'],
    [() => asciiAt(b, 0, 'RIFF') && asciiAt(b, 8, 'WAVE'), 'WAV audio', 'audio/wav', 'wav'],
    [() => asciiAt(b, 0, 'RIFF') && asciiAt(b, 8, 'AVI '), 'AVI video', 'video/x-msvideo', 'avi'],
    [() => asciiAt(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && b.length > 4), 'MP3 audio', 'audio/mpeg', 'mp3'],
    [() => asciiAt(b, 0, 'OggS'), 'Ogg media', 'audio/ogg', 'ogg'],
    [() => asciiAt(b, 0, 'fLaC'), 'FLAC audio', 'audio/flac', 'flac'],
    [() => asciiAt(b, 0, 'MThd'), 'MIDI music', 'audio/midi', 'mid'],
    [() => asciiAt(b, 0, 'BM') && b.length > 26, 'BMP image', 'image/bmp', 'bmp'],
    [() => bytesAt(b, 0, 0, 0, 1, 0), 'Windows icon', 'image/x-icon', 'ico'],
    [() => asciiAt(b, 0, 'II*\0') || asciiAt(b, 0, 'MM\0*'), 'TIFF image', 'image/tiff', 'tif'],
    [() => asciiAt(b, 0, '%PDF-'), 'PDF document', 'application/pdf', 'pdf'],
    [() => asciiAt(b, 0, '%!PS'), 'PostScript document', 'application/postscript', 'ps'],
    [() => asciiAt(b, 0, '{\\rtf'), 'Rich Text document', 'application/rtf', 'rtf'],
    [() => bytesAt(b, 0, 0x1f, 0x8b), 'Gzip compressed data', 'application/gzip', 'gz'],
    [() => asciiAt(b, 0, 'BZh'), 'Bzip2 compressed data', 'application/x-bzip2', 'bz2'],
    [() => bytesAt(b, 0, 0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00), 'XZ compressed data', 'application/x-xz', 'xz'],
    [() => bytesAt(b, 0, 0x28, 0xb5, 0x2f, 0xfd), 'Zstandard compressed data', 'application/zstd', 'zst'],
    [() => bytesAt(b, 0, 0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c), '7-Zip archive', 'application/x-7z-compressed', '7z'],
    [() => asciiAt(b, 0, 'Rar!\x1a\x07'), 'RAR archive', 'application/vnd.rar', 'rar'],
    [() => asciiAt(b, 257, 'ustar'), 'TAR archive', 'application/x-tar', 'tar'],
    [() => asciiAt(b, 0, 'SQLite format 3\0'), 'SQLite database', 'application/vnd.sqlite3', 'sqlite'],
    [() => asciiAt(b, 0, 'wOFF'), 'WOFF font', 'font/woff', 'woff'],
    [() => asciiAt(b, 0, 'wOF2'), 'WOFF2 font', 'font/woff2', 'woff2'],
    [() => bytesAt(b, 0, 0, 1, 0, 0) || asciiAt(b, 0, 'OTTO'), 'TrueType/OpenType font', 'font/ttf', 'ttf'],
    [() => asciiAt(b, 0, '\0asm'), 'WebAssembly module', 'application/wasm', 'wasm'],
    [() => asciiAt(b, 0, 'MZ'), 'Windows executable', 'application/vnd.microsoft.portable-executable', 'exe'],
    [() => asciiAt(b, 0, '\x7fELF'), 'ELF executable', 'application/x-executable', ''],
    [() => bytesAt(b, 0, 0xca, 0xfe, 0xba, 0xbe), 'Java class or Mach-O universal binary', 'application/octet-stream', ''],
    [() => bytesAt(b, 0, 0xcf, 0xfa, 0xed, 0xfe) || bytesAt(b, 0, 0xce, 0xfa, 0xed, 0xfe), 'Mach-O executable', 'application/x-mach-binary', ''],
    [() => bytesAt(b, 0, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1), 'Legacy Office document (OLE2: DOC/XLS/PPT/MSG)', 'application/x-ole-storage', ''],
  ];
  for (const [test, label, mime, ext] of table) if (test()) return { label, mime, ext };
  if (sniff(b).type === 'text') {
    const head = new TextDecoder('utf-8').decode(b.subarray(0, Math.min(b.length, 512))).replace(/^\uFEFF/, '').trimStart().toLowerCase();
    if (head.startsWith('<?xml') && head.includes('<svg') || head.startsWith('<svg')) return { label: 'SVG image (text)', mime: 'image/svg+xml', ext: 'svg' };
    if (head.startsWith('<!doctype html') || head.startsWith('<html')) return { label: 'HTML document (text)', mime: 'text/html', ext: 'html' };
    if (head.startsWith('<?xml')) return { label: 'XML document (text)', mime: 'application/xml', ext: 'xml' };
    if (head.startsWith('{') || head.startsWith('[')) return { label: 'Text (possibly JSON)', mime: 'text/plain', ext: '' };
    return { label: 'Plain text (UTF-8)', mime: 'text/plain', ext: 'txt' };
  }
  return { label: 'Unknown binary data', mime: 'application/octet-stream', ext: '' };
}

const EXT_ALIASES = { jpg: ['jpg', 'jpeg', 'jpe', 'jfif'], tif: ['tif', 'tiff'], mp4: ['mp4', 'm4v'], txt: ['txt', 'text', 'md', 'csv', 'tsv', 'log', 'json', 'js', 'mjs', 'css', 'yml', 'yaml', 'ini', 'srt', 'vtt'], ttf: ['ttf', 'otf'], mid: ['mid', 'midi'], ogg: ['ogg', 'oga', 'ogv', 'opus'], webm: ['webm', 'mkv', 'mka'], gz: ['gz', 'tgz'], heic: ['heic', 'heif'], sqlite: ['sqlite', 'sqlite3', 'db'], html: ['html', 'htm'] };

async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) fail('UNSUPPORTED', 'This browser cannot compute SHA-256 here. Open the page over HTTPS in an up-to-date browser.');
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(d, (x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------------------
// Example fixtures (verified independently: the ZIP below was produced by Python's zipfile).

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const PY_ZIP = 'UEsDBBQAAAAAAAAAIQAgMDo2BgAAAAYAAAAJAAAAaGVsbG8udHh0aGVsbG8KUEsDBBQAAAAIAAAAIQAlilvJBgAAACgAAAAKAAAAZG9jcy9hLnR4dEtMJA4AAFBLAQIUAxQAAAAAAAAAIQAgMDo2BgAAAAYAAAAJAAAAAAAAAAAAAACAAQAAAABoZWxsby50eHRQSwECFAMUAAAACAAAACEAJYpbyQYAAAAoAAAACgAAAAAAAAAAAAAAgAEtAAAAZG9jcy9hLnR4dFBLBQYAAAAAAgACAG8AAABbAAAAAAA=';
const pyZip = () => file('sample.zip', 'application/zip', b64(PY_ZIP));
const txt = (name, s) => file(name, 'text/plain', utf8.encode(s));
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

export const tools = [
  t({ id: 'archive.create-zip', slug: 'create-zip', title: 'Create ZIP archive', summary: 'Bundle several files into one ZIP download, optionally compressed. Duplicate names get a (2) suffix.', tags: ['zip', 'bundle', 'compress', 'share'],
    input: 'file[]', output: 'file',
    params: [{ id: 'compress', label: 'Compress (deflate)', kind: 'bool', default: true, help: 'Store files uncompressed when off. Already-compressed files (JPEG, PNG, MP4) are stored either way.' },
      { id: 'name', label: 'Archive name', kind: 'string', default: 'river-files.zip', maxLength: 100 }],
    run: async (files, p) => {
      const bytes = await writeZip(files, { deflate: p.compress });
      const name = /\.zip$/i.test(p.name) ? p.name : (p.name || 'river-files') + '.zip';
      return file(safeName(name, 'river-files.zip'), 'application/zip', bytes);
    },
    examples: [
      { input: () => [txt('a.txt', 'abc')], params: { compress: false }, check: (o) => o.name === 'river-files.zip' && u32le(o.bytes, 0) === 0x04034b50 && u32le(o.bytes, 14) === 0x352441c2 && o.bytes.length === 30 + 5 + 3 + 46 + 5 + 22 },
      { input: () => [txt('a.txt', 'x'.repeat(1000)), txt('a.txt', 'y')], check: async (o) => { const f = await readZip(o.bytes); return f.length === 2 && f[0].name === 'a.txt' && f[1].name === 'a (2).txt' && f[0].bytes.length === 1000 && o.bytes.length < 400; } },
    ] }),
  t({ id: 'archive.extract-zip', slug: 'extract-zip', title: 'Extract ZIP archive', summary: 'Unpack the files inside a ZIP (store or deflate). Folders are flattened, paths are made safe and sizes are bounded.', tags: ['zip', 'unzip', 'extract'],
    input: 'file', output: 'file[]', accept: '.zip,application/zip',
    run: async (f, _p, ctx) => {
      const files = await readZip(f.bytes, { maxTotal: 128 * 1024 * 1024, check: ctx?.check });
      if (!files.length) fail('INPUT', 'This ZIP contains no files.');
      return files.map((x) => file(x.name, sniff(x.bytes).mime, x.bytes));
    },
    examples: [
      { input: pyZip, check: (o) => o.length === 2 && o[0].name === 'hello.txt' && utf8.decode(o[0].bytes) === 'hello\n' && o[1].name === 'a.txt' && utf8.decode(o[1].bytes) === 'a'.repeat(40) },
      { input: () => file('broken.zip', 'application/zip', utf8.encode('PK\x03\x04 this is not really a zip')), error: 'INPUT' },
    ] }),
  t({ id: 'archive.list-zip', slug: 'list-zip-contents', title: 'List ZIP contents', summary: 'Show every entry in a ZIP with its size, compressed size and method, without extracting anything.', tags: ['zip', 'inspect', 'list'],
    input: 'file', output: 'text', accept: '.zip,application/zip',
    run: (f) => {
      const entries = listZip(f.bytes);
      const clean = (s) => s.replace(/[\u0000-\u001f\u007f]/g, '?');
      const rows = entries.map((e) => [clean(e.name), e.directory ? '-' : String(e.size), e.directory ? '-' : String(e.compressed), e.directory ? 'folder' : methodName(e.method) + (e.encrypted ? ' (encrypted)' : '')]);
      const files = entries.filter((e) => !e.directory);
      const total = files.reduce((n, e) => n + e.size, 0), packed = files.reduce((n, e) => n + e.compressed, 0);
      return ['Name\tSize\tCompressed\tMethod', ...rows.map((r) => r.join('\t')),
        `${files.length} file(s), ${entries.length - files.length} folder(s); ${formatBytes(total)} uncompressed, ${formatBytes(packed)} compressed.`].join('\n');
    },
    examples: [
      { input: pyZip, output: 'Name\tSize\tCompressed\tMethod\nhello.txt\t6\t6\tstore\ndocs/a.txt\t40\t6\tdeflate\n2 file(s), 0 folder(s); 46 bytes uncompressed, 12 bytes compressed.' },
      { input: () => file('x.zip', 'application/zip', new Uint8Array(10)), error: 'INPUT' },
    ] }),
  t({ id: 'archive.file-info', slug: 'file-info', title: 'File type and checksum', summary: 'Identify what a file really is from its bytes, compare it with its extension, and compute its SHA-256 checksum.', tags: ['inspect', 'hash', 'sha256', 'security'],
    input: 'file', output: 'text',
    run: async (f) => {
      const d = detectType(f.bytes);
      const dot = f.name.lastIndexOf('.');
      const ext = dot > 0 ? f.name.slice(dot + 1).toLowerCase() : '';
      const matches = !d.ext || !ext ? null : (EXT_ALIASES[d.ext] || [d.ext]).includes(ext);
      return [`Name: ${f.name}`, `Size: ${f.bytes.length} bytes${f.bytes.length >= 1024 ? ` (${formatBytes(f.bytes.length)})` : ''}`,
        `Detected type: ${d.label}`, `Detected MIME: ${d.mime}`, `Reported MIME: ${f.mime || 'Unknown'}`,
        `Extension: ${ext ? '.' + ext : 'none'}${matches === false ? ` (does not match detected type; expected .${d.ext})` : matches ? ' (matches)' : ''}`,
        `SHA-256: ${await sha256Hex(f.bytes)}`].join('\n');
    },
    examples: [
      { input: () => txt('abc.txt', 'abc'), check: (o) => o.includes('SHA-256: ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') && o.includes('Plain text') && o.includes('(matches)') },
      { input: () => file('photo.png', 'image/png', Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 16)), check: (o) => o.includes('JPEG image') && o.includes('does not match') },
    ] }),
];
