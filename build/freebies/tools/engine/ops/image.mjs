// Image tools. Two families:
//  * Pure byte-level tools (runtime 'any'): inspect headers, read EXIF and remove metadata
//    losslessly by rewriting container segments. They never decode pixels and run in Node.
//  * Canvas tools (runtime 'worker-canvas'): decode with createImageBitmap, draw on an
//    OffscreenCanvas and encode with convertToBlob inside a Web Worker. All geometry and
//    pixel maths is factored into pure exported functions so it can be unit-tested in Node.
// Pure module: browser globals are only touched inside run(), never at import time.
import { defineTool, fail, file, renameExt, utf8 } from '../core.mjs';

// ---------------------------------------------------------------------------------------
// Limits and small helpers

export const IMAGE_LIMITS = Object.freeze({ maxPixels: 50_000_000, maxEdge: 16384 });
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';
const PURE_PERMS = ['read-selected-files', 'local-memory'];
const CANVAS_PERMS = ['read-selected-files', 'local-memory', 'canvas'];

const pure = (spec) => defineTool({ category: 'image', version: 1, permissions: PURE_PERMS, deterministic: true, runtime: 'any', input: 'image', accept: ACCEPT, ...spec });
const canvasTool = (spec) => defineTool({ category: 'image', version: 1, permissions: CANVAS_PERMS, deterministic: false, runtime: 'worker-canvas', input: 'image', output: 'image', accept: ACCEPT, ...spec });

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u32be = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const ascii = (b, i, n) => { let s = ''; for (let k = 0; k < n && i + k < b.length; k++) s += String.fromCharCode(b[i + k]); return s; };
const startsWith = (b, i, s) => i + s.length <= b.length && ascii(b, i, s.length) === s;

function concat(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const damaged = (fmt) => fail('INPUT', `This ${fmt} file is damaged or incomplete. Try exporting it again.`);
const stem = (name) => String(name || 'image').replace(/\.[A-Za-z0-9]{1,8}$/, '');
const outName = (name, suffix, ext) => renameExt(stem(name) + suffix + '.' + ext, ext);
const fmtNum = (n, d = 2) => Number(n.toFixed(d)).toString();

export function detectFormat(b) {
  if (startsWith(b, 0, '\x89PNG\r\n\x1a\n')) return 'PNG';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'JPEG';
  if (startsWith(b, 0, 'RIFF') && startsWith(b, 8, 'WEBP')) return 'WebP';
  if (startsWith(b, 0, 'GIF87a') || startsWith(b, 0, 'GIF89a')) return 'GIF';
  return null;
}

// ---------------------------------------------------------------------------------------
// PNG

/** Walk PNG chunks. Returns [{ type, start, end, dataStart, length, crcOk }]. Throws INPUT if malformed. */
export function parsePng(bytes, { verifyCrc = true } = {}) {
  if (!startsWith(bytes, 0, '\x89PNG\r\n\x1a\n')) damaged('PNG');
  const chunks = [];
  let pos = 8, sawEnd = false;
  while (pos + 12 <= bytes.length) {
    const length = u32be(bytes, pos);
    if (length > 0x7fffffff || pos + 12 + length > bytes.length) damaged('PNG');
    const type = ascii(bytes, pos + 4, 4);
    if (!/^[A-Za-z]{4}$/.test(type)) damaged('PNG');
    const end = pos + 12 + length;
    const crcOk = verifyCrc ? crc32(bytes, pos + 4, pos + 8 + length) === u32be(bytes, pos + 8 + length) : true;
    chunks.push({ type, start: pos, end, dataStart: pos + 8, length, crcOk });
    if (chunks.length === 1 && (type !== 'IHDR' || length !== 13)) damaged('PNG');
    if (chunks.length > 1_000_000) fail('LIMIT', 'This PNG has too many chunks.');
    pos = end;
    if (type === 'IEND') { sawEnd = true; break; }
  }
  if (!sawEnd || !chunks.some((c) => c.type === 'IDAT')) damaged('PNG');
  return { chunks, trailing: bytes.length - pos };
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'cICP', 'mDCv', 'cLLi', 'pHYs', 'bKGD', 'acTL', 'fcTL', 'fdAT']);

/**
 * Remove PNG metadata without touching pixels: text (tEXt/zTXt/iTXt), eXIf, tIME and any
 * other non-essential ancillary chunk. Critical, colour and animation chunks are copied
 * byte-for-byte; every CRC is verified first.
 */
export function stripPng(bytes, { keepIcc = true } = {}) {
  const { chunks, trailing } = parsePng(bytes);
  if (chunks.some((c) => !c.crcOk)) fail('INPUT', 'This PNG has a corrupted chunk (checksum mismatch), so it was not modified.');
  const kept = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)];
  const removed = [];
  for (const c of chunks) {
    const critical = c.type.charCodeAt(0) < 97;
    const keep = critical || (PNG_KEEP.has(c.type) && (keepIcc || c.type !== 'iCCP'));
    if (keep) kept.push(bytes.subarray(c.start, c.end)); else removed.push({ name: c.type, bytes: c.end - c.start });
  }
  if (trailing) removed.push({ name: 'data after IEND', bytes: trailing });
  return { bytes: concat(kept), removed };
}

// ---------------------------------------------------------------------------------------
// JPEG

const SOF_NAMES = { 0xc0: 'Baseline DCT', 0xc1: 'Extended sequential DCT', 0xc2: 'Progressive DCT', 0xc3: 'Lossless', 0xc5: 'Differential sequential DCT', 0xc6: 'Differential progressive DCT', 0xc7: 'Differential lossless', 0xc9: 'Extended sequential DCT (arithmetic)', 0xca: 'Progressive DCT (arithmetic)', 0xcb: 'Lossless (arithmetic)', 0xcd: 'Differential sequential DCT (arithmetic)', 0xce: 'Differential progressive DCT (arithmetic)', 0xcf: 'Differential lossless (arithmetic)' };

/**
 * Walk every JPEG marker segment, including those between progressive scans. Entropy-coded
 * data is recorded as { marker: -1 } spans so a rewrite can copy it verbatim.
 */
export function parseJpeg(bytes) {
  const b = bytes, n = b.length;
  if (n < 4 || b[0] !== 0xff || b[1] !== 0xd8) damaged('JPEG');
  const segments = [{ marker: 0xd8, start: 0, end: 2 }];
  let pos = 2, eoi = -1, guard = 0;
  while (pos < n) {
    if (++guard > 2_000_000) fail('LIMIT', 'This JPEG has too many segments.');
    if (b[pos] !== 0xff) damaged('JPEG');
    let m = pos + 1;
    while (m < n && b[m] === 0xff) m++;
    if (m >= n) break;
    const marker = b[m];
    if (marker === 0x00) damaged('JPEG');
    if (marker === 0xd9) { segments.push({ marker, start: m - 1, end: m + 1 }); eoi = m + 1; break; }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { segments.push({ marker, start: m - 1, end: m + 1 }); pos = m + 1; continue; }
    if (m + 3 > n) damaged('JPEG');
    const len = u16be(b, m + 1);
    if (len < 2 || m + 1 + len > n) damaged('JPEG');
    segments.push({ marker, start: m - 1, end: m + 1 + len });
    pos = m + 1 + len;
    if (marker === 0xda) {
      let i = pos;
      while (i < n) {
        if (b[i] === 0xff) {
          if (i + 1 >= n) { i = n; break; }
          const x = b[i + 1];
          if (x === 0x00 || (x >= 0xd0 && x <= 0xd7)) { i += 2; continue; }
          if (x === 0xff) { i++; continue; }
          break;
        }
        i++;
      }
      segments.push({ marker: -1, start: pos, end: Math.min(i, n) });
      pos = i;
    }
  }
  if (!segments.some((s) => SOF_NAMES[s.marker])) damaged('JPEG');
  return { segments, truncated: eoi < 0, trailing: eoi < 0 ? 0 : n - eoi };
}

const payload = (b, s) => b.subarray(s.start + 4, s.end);

function jpegAppKind(b, s) {
  const p = payload(b, s);
  if (s.marker === 0xe0) return startsWith(p, 0, 'JFIF\0') ? 'JFIF' : startsWith(p, 0, 'JFXX\0') ? 'JFIF thumbnail (JFXX)' : 'APP0';
  if (s.marker === 0xe1) return startsWith(p, 0, 'Exif\0') ? 'EXIF' : startsWith(p, 0, 'http://ns.adobe.com/xap/1.0/') ? 'XMP' : startsWith(p, 0, 'http://ns.adobe.com/xmp/extension/') ? 'Extended XMP' : 'APP1';
  if (s.marker === 0xe2) return startsWith(p, 0, 'ICC_PROFILE\0') ? 'ICC profile' : startsWith(p, 0, 'MPF\0') ? 'Multi-picture (MPF)' : startsWith(p, 0, 'FPXR') ? 'FlashPix' : 'APP2';
  if (s.marker === 0xed) return startsWith(p, 0, 'Photoshop 3.0') ? 'IPTC/Photoshop' : 'APP13';
  if (s.marker === 0xee) return startsWith(p, 0, 'Adobe') ? 'Adobe' : 'APP14';
  if (s.marker === 0xfe) return 'Comment';
  if (s.marker >= 0xe0 && s.marker <= 0xef) return 'APP' + (s.marker - 0xe0);
  return null;
}

/**
 * Remove JPEG metadata losslessly: EXIF/XMP (APP1), IPTC (APP13), comments, vendor APPn
 * blocks, JFIF thumbnails and any data after the end-of-image marker. Keeps JFIF, Adobe
 * (colour transform) and optionally the ICC profile. Scan data is copied byte-for-byte.
 */
export function stripJpeg(bytes, { keepIcc = true } = {}) {
  const { segments, trailing } = parseJpeg(bytes);
  const out = [];
  const removed = [];
  for (const s of segments) {
    const kind = jpegAppKind(bytes, s);
    if (!kind) { out.push(bytes.subarray(s.start, s.end)); continue; }
    if (kind === 'JFIF') {
      const p = payload(bytes, s);
      if (p.length > 14) { // drop the embedded thumbnail, keep version and density
        const seg = Uint8Array.of(0xff, 0xe0, 0x00, 0x10, ...p.subarray(0, 12), 0, 0);
        out.push(seg); removed.push({ name: 'JFIF thumbnail', bytes: s.end - s.start - seg.length });
      } else out.push(bytes.subarray(s.start, s.end));
      continue;
    }
    if (kind === 'Adobe' || (kind === 'ICC profile' && keepIcc)) { out.push(bytes.subarray(s.start, s.end)); continue; }
    removed.push({ name: kind, bytes: s.end - s.start });
  }
  if (trailing) removed.push({ name: 'data after end of image', bytes: trailing });
  return { bytes: concat(out), removed };
}

/** Facts about a JPEG from its headers: frame type, size, components, subsampling, ICC, Adobe. */
export function jpegInfo(bytes) {
  const { segments, truncated, trailing } = parseJpeg(bytes);
  const info = { width: 0, height: 0, components: 0, precision: 0, sof: 0, process: 'Unknown', subsampling: null, adobeTransform: null, icc: null, exif: null, xmp: false, iptc: false, comments: 0, jfif: null, trailing, truncated, scans: 0, metadataBytes: 0 };
  const iccParts = [];
  for (const s of segments) {
    if (s.marker === 0xda) info.scans++;
    if (SOF_NAMES[s.marker] && !info.sof) {
      const p = payload(bytes, s);
      if (p.length < 6) damaged('JPEG');
      info.sof = s.marker; info.process = SOF_NAMES[s.marker];
      info.precision = p[0]; info.height = u16be(p, 1); info.width = u16be(p, 3); info.components = p[5];
      if (p.length < 6 + 3 * info.components) damaged('JPEG');
      if (info.components === 3) {
        const f = (k) => [p[6 + 3 * k + 1] >> 4, p[6 + 3 * k + 1] & 15];
        const [h0, v0] = f(0), [h1, v1] = f(1), [h2, v2] = f(2);
        if (h1 === h2 && v1 === v2 && h1 && v1) {
          const hr = h0 / h1, vr = v0 / v1;
          info.subsampling = hr === 1 && vr === 1 ? '4:4:4' : hr === 2 && vr === 1 ? '4:2:2' : hr === 2 && vr === 2 ? '4:2:0' : hr === 1 && vr === 2 ? '4:4:0' : hr === 4 && vr === 1 ? '4:1:1' : `${h0}x${v0},${h1}x${v1},${h2}x${v2}`;
        }
      }
    }
    const kind = jpegAppKind(bytes, s);
    if (!kind) continue;
    const p = payload(bytes, s);
    if (kind !== 'JFIF' && kind !== 'Adobe' && kind !== 'ICC profile') info.metadataBytes += s.end - s.start;
    if (kind === 'JFIF' && p.length >= 12) info.jfif = { version: `${p[5]}.${String(p[6]).padStart(2, '0')}`, units: p[7], x: u16be(p, 8), y: u16be(p, 10) };
    if (kind === 'EXIF' && !info.exif) info.exif = p.subarray(6);
    if (kind === 'XMP' || kind === 'Extended XMP') info.xmp = true;
    if (kind === 'IPTC/Photoshop') info.iptc = true;
    if (kind === 'Comment') info.comments++;
    if (kind === 'Adobe' && p.length >= 12) info.adobeTransform = p[11];
    if (kind === 'ICC profile' && p.length > 14) iccParts.push({ seq: p[12], data: p.subarray(14) });
  }
  if (!info.width || !info.height) damaged('JPEG');
  if (iccParts.length) info.icc = concat(iccParts.sort((a, b) => a.seq - b.seq).map((x) => x.data));
  return info;
}

// ---------------------------------------------------------------------------------------
// WebP (RIFF)

export function parseWebp(bytes) {
  if (!startsWith(bytes, 0, 'RIFF') || !startsWith(bytes, 8, 'WEBP') || bytes.length < 20) damaged('WebP');
  const riffEnd = Math.min(bytes.length, 8 + u32le(bytes, 4));
  const chunks = [];
  let pos = 12;
  while (pos + 8 <= riffEnd) {
    const type = ascii(bytes, pos, 4), size = u32le(bytes, pos + 4);
    const end = pos + 8 + size + (size & 1);
    if (pos + 8 + size > bytes.length) damaged('WebP');
    chunks.push({ type, start: pos, dataStart: pos + 8, size, end: Math.min(end, bytes.length) });
    if (chunks.length > 100_000) fail('LIMIT', 'This WebP has too many chunks.');
    pos = end;
  }
  if (!chunks.length) damaged('WebP');
  return chunks;
}

export function stripWebp(bytes, { keepIcc = true } = {}) {
  const chunks = parseWebp(bytes);
  const KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', ...(keepIcc ? ['ICCP'] : [])]);
  const out = [];
  const removed = [];
  for (const c of chunks) {
    if (!KEEP.has(c.type)) { removed.push({ name: c.type.trim(), bytes: c.end - c.start }); continue; }
    let seg = bytes.slice(c.start, c.end);
    if (c.type === 'VP8X' && seg.length >= 9) seg[8] &= ~(0x08 | 0x04 | (keepIcc ? 0 : 0x20)); // clear EXIF, XMP (and ICC) flags
    if (seg.length < 8 + c.size + (c.size & 1)) seg = concat([seg, new Uint8Array(8 + c.size + (c.size & 1) - seg.length)]);
    out.push(seg);
  }
  const body = concat(out);
  const header = new Uint8Array(12);
  header.set([0x52, 0x49, 0x46, 0x46]); new DataView(header.buffer).setUint32(4, body.length + 4, true); header.set([0x57, 0x45, 0x42, 0x50], 8);
  return { bytes: concat([header, body]), removed };
}

// ---------------------------------------------------------------------------------------
// GIF

export function parseGif(b) {
  if (!(startsWith(b, 0, 'GIF87a') || startsWith(b, 0, 'GIF89a')) || b.length < 13) damaged('GIF');
  const info = { version: ascii(b, 3, 3), width: u16le(b, 6), height: u16le(b, 8), frames: 0, loop: null, comments: 0, globalColors: b[10] & 0x80 ? 2 << (b[10] & 7) : 0 };
  let pos = 13 + info.globalColors * 3;
  const skipBlocks = () => { for (let guard = 0; ; guard++) { if (pos >= b.length || guard > 10_000_000) damaged('GIF'); const n = b[pos++]; if (n === 0) return; pos += n; } };
  for (;;) {
    if (pos >= b.length) { if (!info.frames) damaged('GIF'); break; } // tolerate a missing trailer
    const kind = b[pos++];
    if (kind === 0x3b) break;
    if (kind === 0x2c) {
      if (pos + 9 > b.length) damaged('GIF');
      const packed = b[pos + 8];
      pos += 9 + (packed & 0x80 ? (2 << (packed & 7)) * 3 : 0) + 1; // descriptor, local table, LZW size
      skipBlocks();
      if (++info.frames > 100_000) fail('LIMIT', 'This GIF has too many frames.');
    } else if (kind === 0x21) {
      const label = b[pos++];
      if (label === 0xff && startsWith(b, pos + 1, 'NETSCAPE2.0') && b[pos + 12] >= 3 && b[pos + 13] === 1) info.loop = u16le(b, pos + 14);
      if (label === 0xfe) info.comments++;
      skipBlocks();
    } else damaged('GIF');
  }
  return info;
}

// ---------------------------------------------------------------------------------------
// EXIF (TIFF) parsing — bounded, offsets validated, loops prevented.

const TIFF_TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

const ORIENTATION = { 1: 'Normal', 2: 'Mirrored horizontally', 3: 'Rotated 180°', 4: 'Mirrored vertically', 5: 'Mirrored horizontally, rotated 270° clockwise', 6: 'Rotated 90° clockwise', 7: 'Mirrored horizontally, rotated 90° clockwise', 8: 'Rotated 270° clockwise' };

// [tag, label, group, sensitive, formatter?]
const EXIF_TAGS = {
  ifd0: new Map([
    [0x010f, ['Camera make', 'Device', true]], [0x0110, ['Camera model', 'Device', true]], [0x0131, ['Software', 'Device', false]],
    [0x0112, ['Orientation', 'Image', false, (v) => ORIENTATION[v] || String(v)]], [0x010e, ['Description', 'Image', true]],
    [0x011a, ['X resolution', 'Image', false]], [0x011b, ['Y resolution', 'Image', false]], [0x0128, ['Resolution unit', 'Image', false, (v) => ({ 1: 'none', 2: 'inches', 3: 'centimetres' })[v] || String(v)]],
    [0x0132, ['Modified date', 'Time', true]], [0x013b, ['Artist', 'People', true]], [0x8298, ['Copyright', 'People', true]],
  ]),
  exif: new Map([
    [0x9003, ['Date taken', 'Time', true]], [0x9004, ['Date digitised', 'Time', true]], [0x9010, ['Time zone offset', 'Time', true]], [0x9011, ['Time zone offset (taken)', 'Time', true]],
    [0x829a, ['Exposure time', 'Camera settings', false, (v) => v > 0 && v < 1 ? `1/${Math.round(1 / v)} s` : `${fmtNum(v, 4)} s`]], [0x829d, ['Aperture', 'Camera settings', false, (v) => `f/${fmtNum(v, 1)}`]],
    [0x8827, ['ISO', 'Camera settings', false]], [0x920a, ['Focal length', 'Camera settings', false, (v) => `${fmtNum(v, 1)} mm`]], [0xa405, ['Focal length (35 mm equivalent)', 'Camera settings', false, (v) => `${v} mm`]],
    [0x9209, ['Flash', 'Camera settings', false, (v) => (v & 1 ? 'Fired' : 'Did not fire')]], [0xa001, ['Colour space', 'Image', false, (v) => ({ 1: 'sRGB', 0xffff: 'Uncalibrated' })[v] || String(v)]],
    [0xa002, ['Pixel width', 'Image', false]], [0xa003, ['Pixel height', 'Image', false]],
    [0xa433, ['Lens make', 'Device', true]], [0xa434, ['Lens model', 'Device', true]], [0xa431, ['Camera serial number', 'Device', true]], [0xa435, ['Lens serial number', 'Device', true]],
    [0xa430, ['Camera owner name', 'People', true]], [0xa420, ['Unique image ID', 'Device', true]],
  ]),
  gps: new Map([
    [0x0006, ['GPS altitude', 'Location', true]], [0x0011, ['GPS image direction', 'Location', true, (v) => `${fmtNum(v, 1)}°`]],
    [0x001d, ['GPS date', 'Location', true]], [0x0007, ['GPS time (UTC)', 'Location', true, (v) => Array.isArray(v) ? v.map((x) => String(Math.floor(x)).padStart(2, '0')).join(':') : String(v)]],
  ]),
};

/** Locate the TIFF block of EXIF metadata in a JPEG, PNG (eXIf) or WebP (EXIF chunk). */
export function findExif(bytes) {
  const fmt = detectFormat(bytes);
  if (fmt === 'JPEG') return jpegInfo(bytes).exif;
  if (fmt === 'PNG') { const { chunks } = parsePng(bytes, { verifyCrc: false }); const c = chunks.find((x) => x.type === 'eXIf'); return c ? bytes.subarray(c.dataStart, c.dataStart + c.length) : null; }
  if (fmt === 'WebP') { const c = parseWebp(bytes).find((x) => x.type === 'EXIF'); if (!c) return null; const d = bytes.subarray(c.dataStart, c.dataStart + c.size); return startsWith(d, 0, 'Exif\0\0') ? d.subarray(6) : d; }
  if (fmt === 'GIF') return null;
  fail('UNSUPPORTED', 'Choose a JPEG, PNG, WebP or GIF image.');
}

/** Parse a TIFF/EXIF block into curated tags. Returns { littleEndian, fields, gps, other }. */
export function parseExif(tiff) {
  const bad = () => fail('INPUT', 'The EXIF block in this image is damaged.');
  if (!(tiff instanceof Uint8Array) || tiff.length < 8) bad();
  const le = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!le && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) bad();
  const v = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const U16 = (o) => v.getUint16(o, le), U32 = (o) => v.getUint32(o, le);
  if (U16(2) !== 42) bad();
  const visited = new Set();
  const raw = { ifd0: new Map(), exif: new Map(), gps: new Map() };
  let other = 0;
  const readValue = (type, count, at) => {
    const size = TIFF_TYPE_SIZE[type];
    if (!size || count > 4096) return undefined;
    const total = size * count;
    const off = total <= 4 ? at : U32(at);
    if (off + total > tiff.length) return undefined;
    if (type === 2) { let s = ''; for (let i = 0; i < count && i < 512; i++) { const c = tiff[off + i]; if (c === 0) break; s += String.fromCharCode(c); } return s.replace(/[\u0000-\u001f\u007f]/g, '').trim(); }
    const vals = [];
    for (let i = 0; i < count; i++) {
      const o = off + i * size;
      switch (type) {
        case 1: case 7: vals.push(tiff[o]); break;
        case 6: vals.push(v.getInt8(o)); break;
        case 3: vals.push(U16(o)); break;
        case 8: vals.push(v.getInt16(o, le)); break;
        case 4: vals.push(U32(o)); break;
        case 9: vals.push(v.getInt32(o, le)); break;
        case 5: { const d = U32(o + 4); vals.push(d ? U32(o) / d : NaN); break; }
        case 10: { const d = v.getInt32(o + 4, le); vals.push(d ? v.getInt32(o, le) / d : NaN); break; }
        case 11: vals.push(v.getFloat32(o, le)); break;
        case 12: vals.push(v.getFloat64(o, le)); break;
      }
    }
    return count === 1 ? vals[0] : vals;
  };
  const readIfd = (offset, into) => {
    if (!offset || visited.has(offset) || visited.size > 8 || offset + 2 > tiff.length) return 0;
    visited.add(offset);
    const count = U16(offset);
    if (count > 512 || offset + 2 + count * 12 > tiff.length) bad();
    const pointers = {};
    for (let i = 0; i < count; i++) {
      const e = offset + 2 + i * 12;
      const tag = U16(e), type = U16(e + 2), n = U32(e + 4);
      if (into === raw.ifd0 && (tag === 0x8769 || tag === 0x8825)) { pointers[tag] = U32(e + 8); continue; }
      const val = readValue(type, n, e + 8);
      if (val === undefined) { other++; continue; }
      into.set(tag, val);
    }
    return pointers;
  };
  const p = readIfd(U32(4), raw.ifd0) || {};
  if (p[0x8769]) readIfd(p[0x8769], raw.exif);
  if (p[0x8825]) readIfd(p[0x8825], raw.gps);

  const fields = [];
  for (const group of ['ifd0', 'exif', 'gps']) {
    for (const [tag, val] of raw[group]) {
      const def = EXIF_TAGS[group].get(tag);
      if (!def) { if (!(group === 'gps' && tag <= 4)) other++; continue; }
      const [label, section, sensitive, format] = def;
      let shown;
      if (format) shown = format(val);
      else if (Array.isArray(val)) shown = val.map((x) => (typeof x === 'number' ? fmtNum(x, 4) : x)).join(', ');
      else shown = typeof val === 'number' ? fmtNum(val, 4) : String(val);
      if (group === 'gps' && tag === 6) shown = `${fmtNum(Number(val), 1)} m ${raw.gps.get(5) === 1 ? 'below' : 'above'} sea level`;
      if (shown === '' || shown === 'NaN') continue;
      fields.push({ group, tag, label, section, sensitive, value: shown.slice(0, 200), raw: val });
    }
  }
  const dms = (x) => Array.isArray(x) && x.length === 3 && x.every(Number.isFinite) ? x[0] + x[1] / 60 + x[2] / 3600 : null;
  let gps = null;
  const lat = dms(raw.gps.get(2)), lon = dms(raw.gps.get(4));
  if (lat !== null && lon !== null && lat <= 90 && lon <= 180) {
    const la = raw.gps.get(1) === 'S' ? -lat : lat, lo = raw.gps.get(3) === 'W' ? -lon : lon;
    gps = { latitude: Number(la.toFixed(6)), longitude: Number(lo.toFixed(6)) };
  }
  return { littleEndian: le, fields, gps, other };
}

/** Plain-text EXIF report with privacy-sensitive fields marked [!]. */
export function exifReport(bytes) {
  const tiff = findExif(bytes);
  if (!tiff) return 'No EXIF metadata found in this image.';
  const ex = parseExif(tiff);
  const lines = [`EXIF metadata found (${ex.littleEndian ? 'little' : 'big'}-endian TIFF).`, 'Fields marked [!] can reveal where, when or with which device the photo was taken, or who took it.', ''];
  const sections = ['Location', 'Time', 'People', 'Device', 'Camera settings', 'Image'];
  if (ex.gps) lines.push('Location', `[!] GPS position: ${ex.gps.latitude.toFixed(6)}, ${ex.gps.longitude.toFixed(6)} (decimal degrees)`);
  for (const sec of sections) {
    const fs = ex.fields.filter((f) => f.section === sec);
    if (!fs.length) continue;
    if (!(sec === 'Location' && ex.gps)) lines.push(sec);
    for (const f of fs) lines.push(`${f.sensitive ? '[!] ' : ''}${f.label}: ${f.value}`);
  }
  if (ex.other) lines.push('', `Other EXIF tags not shown: ${ex.other}`);
  const flags = [];
  if (ex.gps || ex.fields.some((f) => f.section === 'Location')) flags.push('GPS location');
  if (ex.fields.some((f) => f.section === 'Time')) flags.push('date and time');
  if (ex.fields.some((f) => f.tag === 0xa431 || f.tag === 0xa435 || f.tag === 0xa420)) flags.push('device serial number or unique ID');
  if (ex.fields.some((f) => f.section === 'People')) flags.push('names or copyright');
  if (ex.fields.some((f) => f.tag === 0x010f || f.tag === 0x0110)) flags.push('camera make/model');
  lines.push('', flags.length ? `Privacy summary: contains ${flags.join(', ')}. Use "Remove photo metadata" before sharing if that matters.` : 'Privacy summary: no location, time, identity or device fields among the tags shown.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------
// Inspection

const PNG_COLOR = { 0: 'Grayscale', 2: 'RGB', 3: 'Indexed (palette)', 4: 'Grayscale + alpha', 6: 'RGBA' };

/** Header-level facts for PNG, JPEG, WebP and GIF. Never decodes pixels. */
export function inspectImage(bytes) {
  const fmt = detectFormat(bytes);
  if (fmt === 'PNG') {
    const { chunks, trailing } = parsePng(bytes, { verifyCrc: false });
    const h = chunks[0].dataStart;
    const actl = chunks.find((c) => c.type === 'acTL');
    const types = chunks.map((c) => c.type);
    const text = chunks.filter((c) => c.type === 'tEXt' || c.type === 'zTXt' || c.type === 'iTXt').map((c) => { let k = ''; for (let i = c.dataStart; i < c.dataStart + Math.min(c.length, 79) && bytes[i]; i++) k += String.fromCharCode(bytes[i]); return k.replace(/[^\x20-\x7e]/g, '?'); });
    return { format: 'PNG', mime: 'image/png', width: u32be(bytes, h), height: u32be(bytes, h + 4), bitDepth: bytes[h + 8], colorType: bytes[h + 9], colorName: PNG_COLOR[bytes[h + 9]] || 'Unknown', interlaced: bytes[h + 12] === 1,
      frames: actl ? u32be(bytes, actl.dataStart) : 1, animated: !!actl, transparency: bytes[h + 9] === 4 || bytes[h + 9] === 6 || types.includes('tRNS'),
      metadata: { exif: types.includes('eXIf'), icc: types.includes('iCCP'), text, time: types.includes('tIME'), trailing } };
  }
  if (fmt === 'JPEG') {
    const j = jpegInfo(bytes);
    let orientation = null;
    if (j.exif) { try { const o = parseExif(j.exif).fields.find((f) => f.group === 'ifd0' && f.tag === 0x0112); orientation = o ? o.raw : null; } catch { /* damaged EXIF is reported as present only */ } }
    return { format: 'JPEG', mime: 'image/jpeg', width: j.width, height: j.height, process: j.process, progressive: [0xc2, 0xc6, 0xca, 0xce].includes(j.sof), precision: j.precision, components: j.components,
      colorName: ({ 1: 'Grayscale', 3: j.adobeTransform === 0 ? 'RGB' : 'YCbCr (colour)', 4: j.adobeTransform === 2 ? 'YCCK' : 'CMYK' })[j.components] || 'Unknown', subsampling: j.subsampling, frames: 1, animated: false,
      orientation, metadata: { exif: !!j.exif, xmp: j.xmp, iptc: j.iptc, icc: !!j.icc, comments: j.comments, trailing: j.trailing, bytes: j.metadataBytes }, truncated: j.truncated };
  }
  if (fmt === 'WebP') {
    const chunks = parseWebp(bytes);
    const first = chunks[0], d = first.dataStart;
    let width, height, kind;
    if (first.type === 'VP8X' && first.size >= 10) { kind = 'Extended (VP8X)'; width = u24le(bytes, d + 4) + 1; height = u24le(bytes, d + 7) + 1; }
    else if (first.type === 'VP8 ' && first.size >= 10 && bytes[d + 3] === 0x9d && bytes[d + 4] === 0x01 && bytes[d + 5] === 0x2a) { kind = 'Lossy (VP8)'; width = u16le(bytes, d + 6) & 0x3fff; height = u16le(bytes, d + 8) & 0x3fff; }
    else if (first.type === 'VP8L' && first.size >= 5 && bytes[d] === 0x2f) { kind = 'Lossless (VP8L)'; const bits = u32le(bytes, d + 1); width = (bits & 0x3fff) + 1; height = ((bits >>> 14) & 0x3fff) + 1; }
    else damaged('WebP');
    const types = chunks.map((c) => c.type);
    const frames = types.filter((x) => x === 'ANMF').length;
    const coding = types.includes('VP8L') || (first.type === 'VP8L') ? (types.includes('VP8 ') ? 'mixed' : 'lossless') : 'lossy';
    return { format: 'WebP', mime: 'image/webp', width, height, container: kind, coding: frames ? 'animated' : coding, frames: frames || 1, animated: frames > 0, transparency: types.includes('ALPH') || (first.type === 'VP8X' && (bytes[d] & 0x10) !== 0) || first.type === 'VP8L',
      metadata: { exif: types.includes('EXIF'), xmp: types.includes('XMP '), icc: types.includes('ICCP') } };
  }
  if (fmt === 'GIF') {
    const g = parseGif(bytes);
    return { format: 'GIF', mime: 'image/gif', width: g.width, height: g.height, version: g.version, frames: g.frames, animated: g.frames > 1, loop: g.loop, globalColors: g.globalColors, metadata: { comments: g.comments } };
  }
  fail('UNSUPPORTED', 'Choose a PNG, JPEG, WebP or GIF image.');
}

function infoReport(f, i) {
  const yes = (x) => (x ? 'yes' : 'no');
  const mp = (i.width * i.height / 1e6);
  const out = [`File: ${f.name}`, `Format: ${i.format}`, `Dimensions: ${i.width} × ${i.height} px (${mp >= 0.1 ? fmtNum(mp, 1) : fmtNum(mp, 3)} MP)`, `File size: ${f.bytes.length} bytes`];
  const g = (a, b) => { const r = (x, y) => (y ? r(y, x % y) : x); return r(a, b) || 1; };
  const d = g(i.width, i.height);
  if (i.width / d <= 50 && i.height / d <= 50) out.push(`Aspect ratio: ${i.width / d}:${i.height / d}`);
  if (i.format === 'PNG') out.push(`Colour: ${i.colorName}, ${i.bitDepth}-bit`, `Interlaced: ${yes(i.interlaced)}`, `Transparency: ${yes(i.transparency)}`, `Animated (APNG): ${i.animated ? `yes, ${i.frames} frames` : 'no'}`,
    `EXIF: ${yes(i.metadata.exif)}`, `ICC profile: ${yes(i.metadata.icc)}`, `Text chunks: ${i.metadata.text.length ? i.metadata.text.join(', ') : 'none'}`, `Timestamp chunk: ${yes(i.metadata.time)}`);
  if (i.format === 'JPEG') out.push(`Encoding: ${i.process} (${i.progressive ? 'progressive' : 'not progressive'})`, `Colour: ${i.colorName}, ${i.components} component(s), ${i.precision}-bit`, ...(i.subsampling ? [`Chroma subsampling: ${i.subsampling}`] : []),
    `EXIF: ${yes(i.metadata.exif)}${i.orientation ? ` (orientation: ${ORIENTATION[i.orientation] || i.orientation})` : ''}`, `XMP: ${yes(i.metadata.xmp)}`, `IPTC: ${yes(i.metadata.iptc)}`, `ICC profile: ${yes(i.metadata.icc)}`, `Comments: ${i.metadata.comments}`,
    ...(i.metadata.trailing ? [`Data after end of image: ${i.metadata.trailing} bytes (for example an embedded second image)`] : []), ...(i.truncated ? ['Warning: the file ends before the end-of-image marker (truncated).'] : []));
  if (i.format === 'WebP') out.push(`Container: ${i.container}`, `Compression: ${i.coding}`, `Transparency: ${yes(i.transparency)}`, `Animated: ${i.animated ? `yes, ${i.frames} frames` : 'no'}`, `EXIF: ${yes(i.metadata.exif)}`, `XMP: ${yes(i.metadata.xmp)}`, `ICC profile: ${yes(i.metadata.icc)}`);
  if (i.format === 'GIF') out.push(`Version: GIF${i.version}`, `Frames: ${i.frames}`, `Animated: ${yes(i.animated)}${i.animated ? `, ${i.loop === null ? 'plays once' : i.loop === 0 ? 'loops forever' : `loops ${i.loop} times`}` : ''}`, `Global palette: ${i.globalColors ? i.globalColors + ' colours' : 'none'}`, `Comments: ${i.metadata.comments}`);
  return out.join('\n');
}

// ---------------------------------------------------------------------------------------
// Pure geometry (unit-tested in Node)

/** Check decoded/output dimensions against the limits; throws LIMIT with a helpful message. */
export function checkDims(w, h, what = 'image') {
  if (!(Number.isInteger(w) && Number.isInteger(h) && w >= 1 && h >= 1)) fail('INPUT', `The ${what} has no usable size.`);
  if (w > IMAGE_LIMITS.maxEdge || h > IMAGE_LIMITS.maxEdge) fail('LIMIT', `The ${what} would be ${w} × ${h} px; the limit is 16,384 px per edge.`);
  if (w * h > IMAGE_LIMITS.maxPixels) fail('LIMIT', `The ${what} would be ${fmtNum(w * h / 1e6, 1)} megapixels; the limit is 50 megapixels.`);
  return true;
}

/**
 * Target size for a resize. mode: 'max-edge' | 'width' | 'height' | 'exact' | 'percent'.
 * keepAspect (exact mode) fits inside width×height; noUpscale never enlarges.
 */
export function fitBox(w, h, { mode = 'max-edge', size = 1600, width = w, height = h, percent = 100, keepAspect = true, noUpscale = true } = {}) {
  if (!(w > 0 && h > 0)) fail('INPUT', 'The image has no usable size.');
  let s;
  if (mode === 'exact' && !keepAspect) {
    const tw = noUpscale ? Math.min(width, w) : width, th = noUpscale ? Math.min(height, h) : height;
    return { width: Math.max(1, Math.round(tw)), height: Math.max(1, Math.round(th)) };
  }
  if (mode === 'max-edge') s = size / Math.max(w, h);
  else if (mode === 'width') s = width / w;
  else if (mode === 'height') s = height / h;
  else if (mode === 'percent') s = percent / 100;
  else if (mode === 'exact') s = Math.min(width / w, height / h);
  else fail('PARAM', 'Choose a valid resize mode.');
  if (!(s > 0) || !Number.isFinite(s)) fail('PARAM', 'Enter a size greater than zero.');
  if (noUpscale) s = Math.min(s, 1);
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** Parse "16:9", "4x5" or "1.91:1" into a positive ratio pair. */
export function parseAspect(text) {
  const m = /^\s*(\d{1,5}(?:\.\d{1,4})?)\s*[:x×/]\s*(\d{1,5}(?:\.\d{1,4})?)\s*$/i.exec(String(text));
  const a = m ? Number(m[1]) : NaN, b = m ? Number(m[2]) : NaN;
  if (!(a > 0 && b > 0) || a / b > 100 || b / a > 100) fail('PARAM', 'Enter an aspect ratio like 16:9 or 1.91:1.');
  return [a, b];
}

/** Largest crop of ratio rw:rh inside w×h. anchor: center|top|bottom|left|right. */
export function cropRect(w, h, rw, rh, anchor = 'center') {
  const target = rw / rh;
  let cw = w, ch = h;
  if (w / h > target) cw = Math.max(1, Math.min(w, Math.round(h * target))); else ch = Math.max(1, Math.min(h, Math.round(w / target)));
  let x = Math.floor((w - cw) / 2), y = Math.floor((h - ch) / 2);
  if (anchor === 'top') y = 0; else if (anchor === 'bottom') y = h - ch; else if (anchor === 'left') x = 0; else if (anchor === 'right') x = w - cw;
  return { x, y, width: cw, height: ch };
}

/** Smallest canvas of ratio rw:rh that contains w×h plus an optional margin (% of the longer side). */
export function padRect(w, h, rw, rh, marginPct = 0) {
  const m = Math.round(Math.max(w, h) * marginPct / 100);
  const iw = w + 2 * m, ih = h + 2 * m;
  const target = rw / rh;
  let cw = iw, ch = ih;
  if (iw / ih > target) ch = Math.round(iw / target); else cw = Math.round(ih * target);
  cw = Math.max(cw, iw); ch = Math.max(ch, ih);
  return { width: cw, height: ch, x: Math.floor((cw - w) / 2), y: Math.floor((ch - h) / 2) };
}

/** Canvas size after rotating by a multiple of 90 degrees. */
export function rotatedSize(w, h, degrees) {
  const d = ((Number(degrees) % 360) + 360) % 360;
  if (d % 90 !== 0) fail('PARAM', 'Rotate by 90, 180 or 270 degrees.');
  return d === 90 || d === 270 ? { width: h, height: w } : { width: w, height: h };
}

/** Parse "#rgb", "#rrggbb" or "transparent". Returns a CSS colour string or null for transparent. */
export function parseColor(text) {
  const s = String(text || '').trim().toLowerCase();
  if (s === 'transparent' || s === 'none') return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (!m) fail('PARAM', 'Enter a colour like #ffffff, #000 or transparent.');
  const hex = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  return '#' + hex;
}

/**
 * Brightness/contrast/saturation (1 = unchanged) and grayscale on RGBA pixels, in place.
 * Same maths as the CSS filter functions brightness(), contrast(), saturate(), applied in order.
 */
export function adjustPixels(data, { brightness = 1, contrast = 1, saturation = 1, grayscale = false } = {}) {
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) { const b = Math.min(255, i * brightness); lut[i] = (b - 127.5) * contrast + 127.5; }
  const s = grayscale ? 0 : saturation;
  const identityLut = brightness === 1 && contrast === 1;
  const doSat = s !== 1;
  const a = 0.213 + 0.787 * s, b = 0.715 - 0.715 * s, c = 0.072 - 0.072 * s;
  const d = 0.213 - 0.213 * s, e = 0.715 + 0.285 * s, f = 0.072 + 0.928 * s;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], bl = data[i + 2];
    if (!identityLut) { r = lut[r]; g = lut[g]; bl = lut[bl]; }
    if (doSat) {
      const nr = a * r + b * g + c * bl, ng = d * r + e * g + c * bl, nb = d * r + b * g + f * bl;
      r = nr; g = ng; bl = nb;
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = bl;
  }
  return data;
}

export const PAGE_SIZES = Object.freeze({ a4: [595.28, 841.89], letter: [612, 792] });
const MAX_PAGE_PT = 14400;

/** Place an image of w×h px on a PDF page. page: a4|letter|fit (96 dpi); margin in points. */
export function pdfLayout(w, h, { page = 'a4', orientation = 'auto', margin = 0 } = {}) {
  if (!(w > 0 && h > 0)) fail('INPUT', 'An image has no usable size.');
  if (page === 'fit') {
    let iw = w * 0.75, ih = h * 0.75;
    const k = Math.min(1, (MAX_PAGE_PT - 2 * margin) / iw, (MAX_PAGE_PT - 2 * margin) / ih);
    iw *= k; ih *= k;
    return { pageW: iw + 2 * margin, pageH: ih + 2 * margin, x: margin, y: margin, w: iw, h: ih };
  }
  const size = PAGE_SIZES[page];
  if (!size) fail('PARAM', 'Choose A4, Letter or fit-to-image.');
  let [pw, ph] = size;
  if (orientation === 'landscape' || (orientation === 'auto' && w > h)) [pw, ph] = [ph, pw];
  const aw = Math.max(1, pw - 2 * margin), ah = Math.max(1, ph - 2 * margin);
  const s = Math.min(aw / w, ah / h);
  const iw = w * s, ih = h * s;
  return { pageW: pw, pageH: ph, x: (pw - iw) / 2, y: (ph - ih) / 2, w: iw, h: ih };
}

// ---------------------------------------------------------------------------------------
// Pure writers: JPEG pages -> PDF, PNGs -> ICO

const pdfNum = (n) => fmtNum(n, 3);

/**
 * Assemble a PDF with one JPEG per page, embedded without re-encoding (DCTDecode).
 * pages: [{ jpeg: Uint8Array }]; options: { page, orientation, margin (points) }.
 * Uses the JPEG's own dimensions, colour components and ICC profile (if it matches).
 */
export function jpegsToPdf(pages, { page = 'a4', orientation = 'auto', margin = 0 } = {}) {
  if (!Array.isArray(pages) || pages.length === 0) fail('INPUT', 'Add at least one image.');
  if (pages.length > 10_000) fail('LIMIT', 'Too many pages.');
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let length = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); length += b.length; };
  const obj = (n, ...body) => { offsets[n] = length; push(`${n} 0 obj\n`); for (const b of body) push(b); push('\nendobj\n'); };
  push('%PDF-1.4\n'); push(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  const prepared = pages.map(({ jpeg }, i) => {
    if (!(jpeg instanceof Uint8Array) || detectFormat(jpeg) !== 'JPEG') fail('INPUT', `Page ${i + 1} is not a JPEG image.`);
    const info = jpegInfo(jpeg);
    if (info.precision !== 8 || ![1, 3, 4].includes(info.components) || [0xc3, 0xc7, 0xcb, 0xcf].includes(info.sof)) fail('UNSUPPORTED', `Page ${i + 1} uses a JPEG variant PDF viewers cannot display.`);
    const n = { 1: 1, 3: 3, 4: 4 }[info.components];
    const iccSpace = info.icc && info.icc.length > 128 ? ascii(info.icc, 16, 4) : '';
    const iccOk = (n === 3 && iccSpace === 'RGB ') || (n === 1 && iccSpace === 'GRAY') || (n === 4 && iccSpace === 'CMYK');
    return { jpeg, info, n, icc: iccOk ? info.icc : null };
  });
  // Object numbering: 1 catalog, 2 pages, then per page: page, image, content [, icc]
  let next = 3;
  const plan = prepared.map((p) => { const ids = { page: next, image: next + 1, content: next + 2, icc: p.icc ? next + 3 : 0 }; next += p.icc ? 4 : 3; return { ...p, ids }; });
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${plan.length} /Kids [${plan.map((p) => p.ids.page + ' 0 R').join(' ')}] >>`);
  for (const p of plan) {
    const L = pdfLayout(p.info.width, p.info.height, { page, orientation, margin });
    const draw = `q\n${pdfNum(L.w)} 0 0 ${pdfNum(L.h)} ${pdfNum(L.x)} ${pdfNum(L.y)} cm\n/Im0 Do\nQ\n`;
    obj(p.ids.page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pdfNum(L.pageW)} ${pdfNum(L.pageH)}] /Resources << /XObject << /Im0 ${p.ids.image} 0 R >> >> /Contents ${p.ids.content} 0 R >>`);
    const cs = p.icc ? `[/ICCBased ${p.ids.icc} 0 R]` : ({ 1: '/DeviceGray', 3: '/DeviceRGB', 4: '/DeviceCMYK' })[p.n];
    const decode = p.n === 4 && p.info.adobeTransform !== null ? ' /Decode [1 0 1 0 1 0 1 0]' : '';
    obj(p.ids.image, `<< /Type /XObject /Subtype /Image /Width ${p.info.width} /Height ${p.info.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode${decode} /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream');
    obj(p.ids.content, `<< /Length ${draw.length} >>\nstream\n${draw}endstream`);
    if (p.icc) obj(p.ids.icc, `<< /N ${p.n} /Length ${p.icc.length} >>\nstream\n`, p.icc, '\nendstream');
  }
  const xref = length;
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return concat(parts);
}

/** Pack PNG images (each ≤ 256 px square) into a Windows .ico container (PNG-compressed entries). */
export function pngsToIco(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 64) fail('INPUT', 'An icon needs between 1 and 64 images.');
  const header = new Uint8Array(6 + 16 * entries.length);
  const v = new DataView(header.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, entries.length, true);
  let offset = header.length;
  entries.forEach(({ png }, i) => {
    if (detectFormat(png) !== 'PNG') fail('INPUT', 'Icon entries must be PNG images.');
    const w = u32be(png, 16), h = u32be(png, 20);
    if (w > 256 || h > 256) fail('PARAM', 'Icon images must be at most 256 × 256 px.');
    const e = 6 + 16 * i;
    header[e] = w === 256 ? 0 : w; header[e + 1] = h === 256 ? 0 : h;
    v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true); v.setUint32(e + 8, png.length, true); v.setUint32(e + 12, offset, true);
    offset += png.length;
  });
  return concat([header, ...entries.map((x) => x.png)]);
}

// ---------------------------------------------------------------------------------------
// Canvas runtime helpers (only called inside run(), in a worker or page with canvas)

function requireCanvas() {
  if (typeof OffscreenCanvas !== 'function' || typeof createImageBitmap !== 'function' || typeof Blob !== 'function') {
    fail('UNSUPPORTED', 'This browser cannot edit images in the background. Update to a current browser and try again.');
  }
}

/** Decode with size checks before (from headers) and after decoding. */
async function decode(input) {
  requireCanvas();
  let info = null;
  try { info = inspectImage(input.bytes); } catch (e) { if (e && e.code === 'LIMIT') throw e; }
  if (info) checkDims(info.width, info.height);
  let bmp;
  try { bmp = await createImageBitmap(new Blob([input.bytes], { type: info?.mime || input.mime || '' })); } catch { fail('INPUT', 'This image could not be decoded. Choose a PNG, JPEG, WebP or GIF file.'); }
  try { checkDims(bmp.width, bmp.height); } catch (e) { bmp.close?.(); throw e; }
  return { bmp, info };
}

function surface(w, h, fill) {
  checkDims(w, h, 'result');
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: false });
  if (!g) fail('UNSUPPORTED', 'This browser cannot create an image canvas.');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  if (fill) { g.fillStyle = fill; g.fillRect(0, 0, w, h); }
  return { c, g };
}

/** Draw with repeated halving when shrinking a lot, which avoids aliasing in every browser. */
function drawScaled(g, src, sx, sy, sw, sh, dx, dy, dw, dh) {
  let cur = src, cx = sx, cy = sy, cw = sw, ch = sh;
  while (cw >= dw * 2 && ch >= dh * 2) {
    const nw = Math.max(Math.ceil(cw / 2), Math.round(dw)), nh = Math.max(Math.ceil(ch / 2), Math.round(dh));
    const s = surface(nw, nh);
    s.g.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh);
    cur = s.c; cx = 0; cy = 0; cw = nw; ch = nh;
  }
  g.drawImage(cur, cx, cy, cw, ch, dx, dy, dw, dh);
}

const FORMATS = { png: { mime: 'image/png', ext: 'png', label: 'PNG' }, jpeg: { mime: 'image/jpeg', ext: 'jpg', label: 'JPEG' }, webp: { mime: 'image/webp', ext: 'webp', label: 'WebP' } };
function outputFormat(input, choice = 'same') {
  if (choice !== 'same') return FORMATS[choice] || fail('PARAM', 'Choose PNG, JPEG or WebP.');
  const mime = detectFormat(input.bytes);
  return mime === 'JPEG' ? FORMATS.jpeg : mime === 'WebP' ? FORMATS.webp : FORMATS.png;
}

async function encode(c, fmt, quality = 0.92) {
  let blob;
  try { blob = await c.convertToBlob({ type: fmt.mime, quality }); } catch { fail('LIMIT', 'The browser could not encode an image this large. Try a smaller size.'); }
  if (blob.type !== fmt.mime) fail('UNSUPPORTED', `This browser cannot save ${fmt.label} images. Choose PNG or JPEG instead.`);
  return new Uint8Array(await blob.arrayBuffer());
}

/** Shared pipeline for single-image tools: decode, draw into a new canvas, encode. */
async function transform(input, p, { width, height, suffix, fill, draw, format = p.format, after }) {
  const { bmp } = await decode(input);
  try {
    const W = typeof width === 'function' ? width(bmp) : width, H = typeof height === 'function' ? height(bmp) : height;
    const fmt = outputFormat(input, format);
    const bg = fill ?? (fmt.mime === 'image/jpeg' ? '#ffffff' : null);
    const { c, g } = surface(W, H, fmt.mime === 'image/jpeg' && !bg ? '#ffffff' : bg);
    draw(g, bmp, W, H);
    if (after) after(g, W, H);
    const bytes = await encode(c, fmt, (p.quality ?? 92) / 100);
    return file(outName(input.name, typeof suffix === 'function' ? suffix(W, H) : suffix, fmt.ext), fmt.mime, bytes);
  } finally { bmp.close?.(); }
}

const FORMAT_PARAM = { id: 'format', label: 'Output format', kind: 'enum', default: 'same', options: [{ value: 'same', label: 'Same as input (GIF becomes PNG)' }, { value: 'png', label: 'PNG (lossless)' }, { value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }] };
const QUALITY_PARAM = { id: 'quality', label: 'Quality (JPEG/WebP)', kind: 'int', default: 92, min: 1, max: 100, help: 'Ignored for PNG. Lower values make smaller files with more artefacts.' };
const RATIO_OPTIONS = [['1:1', 'Square 1:1'], ['4:5', 'Portrait 4:5'], ['9:16', 'Story 9:16'], ['16:9', 'Widescreen 16:9'], ['3:2', 'Photo 3:2'], ['2:3', 'Photo portrait 2:3'], ['4:3', 'Classic 4:3'], ['3:4', 'Classic portrait 3:4'], ['custom', 'Custom']].map(([value, label]) => ({ value, label }));
const ratioOf = (p) => (p.ratio === 'custom' ? parseAspect(p.custom) : parseAspect(p.ratio));
const FAVICON_SIZES = [[16, 'favicon-16x16.png'], [32, 'favicon-32x32.png'], [48, 'favicon-48x48.png'], [180, 'apple-touch-icon.png'], [192, 'android-chrome-192x192.png'], [512, 'android-chrome-512x512.png']];

// ---------------------------------------------------------------------------------------
// Example fixtures for the pure tools. The JPEG was produced by libvips (sharp) with EXIF
// written by libexif: Make RiverCam, Model "Model 1", GPS 37°46'29.64"N 122°25'9.84"W.

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const EXIF_JPEG = '/9j/4QGKRXhpZgAASUkqAAgAAAAJAA8BAgAJAAAAkgAAABABAgAIAAAAigAAABIBAwABAAAAAQAAABoBBQABAAAAegAAABsBBQABAAAAggAAACgBAwABAAAAAgAAABMCAwABAAAAAQAAAGmHBAABAAAAnAAAACWIBAABAAAAHAEAAAAAAAA4YwAA6AMAADhjAADoAwAATW9kZWwgMQBSaXZlckNhbQAACAAAkAcABAAAADAyMTADkAIAFAAAAAgBAAABkQcABAAAAAECAwAAoAcABAAAADAxMDABoAMAAQAAAP//AAACoAQAAQAAAAQAAAADoAQAAQAAAAMAAAAxpAIABgAAAAIBAAAAAAAAU04xMjMAMjAyNDowNTowMSAxMDoyMDozMAAEAAEAAgACAAAATgAAAAIABQADAAAAagEAAAMAAgACAAAAVwAAAAQABQADAAAAUgEAAAAAAAB6AAAAAQAAABkAAAABAAAA2AMAAGQAAAAlAAAAAQAAAC4AAAABAAAAlAsAAGQAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAADAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCWAAon/9k=';
const ANIM_GIF = 'R0lGODlhBAADAIAAAExpccAwICH5BAUAAAAALAAAAAAEAAMAAAIDjI9WACH5BAUAAAAALAAAAAAEAAMAgExpcSAwwAIDjI9WADs=';
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length); out.set(utf8.encode(type), 4); out.set(data, 8); v.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}
/** 1×1 8-bit grayscale PNG (pixel 0) with a tEXt "Author" chunk and a tIME chunk. */
const tinyPng = () => concat([Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), pngChunk('IHDR', Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0)),
  pngChunk('tEXt', utf8.encode('Author\0Ana Example')), pngChunk('tIME', Uint8Array.of(0x07, 0xe8, 5, 1, 10, 20, 30)),
  pngChunk('IDAT', Uint8Array.of(0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01)), pngChunk('IEND', new Uint8Array(0))]);
const jpegFile = () => file('photo.jpg', 'image/jpeg', b64(EXIF_JPEG));
const pngFile = () => file('note.png', 'image/png', tinyPng());

export const tools = [
  pure({ id: 'image.info', slug: 'image-info', title: 'Image info', summary: 'Read format, dimensions, colour type, progressive or animated status and which metadata an image carries, from its headers.', tags: ['inspect', 'dimensions', 'metadata'],
    output: 'text', run: (f) => infoReport(f, inspectImage(f.bytes)),
    examples: [
      { input: jpegFile, check: (o) => o.includes('Format: JPEG') && o.includes('Dimensions: 4 × 3 px') && o.includes('Baseline DCT (not progressive)') && o.includes('EXIF: yes') && o.includes('Chroma subsampling: 4:2:0') },
      { input: pngFile, check: (o) => o.includes('Dimensions: 1 × 1 px') && o.includes('Colour: Grayscale, 8-bit') && o.includes('Text chunks: Author') && o.includes('Timestamp chunk: yes') },
      { input: () => file('anim.gif', 'image/gif', b64(ANIM_GIF)), check: (o) => o.includes('Frames: 2') && o.includes('Animated: yes') && o.includes('4 × 3 px') },
      { input: () => file('bad.png', 'image/png', Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13)), error: 'INPUT' },
    ] }),
  pure({ id: 'image.exif', slug: 'exif-viewer', title: 'EXIF viewer', summary: 'Show camera, date, settings and GPS location stored in a photo, with privacy-sensitive fields clearly marked.', tags: ['exif', 'privacy', 'gps', 'metadata'],
    output: 'text', run: (f) => exifReport(f.bytes),
    examples: [
      { input: jpegFile, check: (o) => o.includes('[!] GPS position: 37.774900, -122.419400') && o.includes('[!] Camera make: RiverCam') && o.includes('[!] Camera model: Model 1') && o.includes('[!] Date taken: 2024:05:01 10:20:30') && o.includes('[!] Camera serial number: SN123') && o.includes('Privacy summary: contains GPS location') },
      { input: pngFile, output: 'No EXIF metadata found in this image.' },
      { input: () => file('bad.jpg', 'image/jpeg', Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0xff, 0xd9)), error: 'INPUT' },
    ] }),
  pure({ id: 'image.strip-metadata', slug: 'remove-photo-metadata', title: 'Remove photo metadata (lossless)', summary: 'Delete EXIF, GPS, XMP, IPTC, comments and text chunks from JPEG, PNG or WebP without re-encoding. Orientation tags are removed too.', tags: ['privacy', 'exif', 'gps', 'clean'],
    output: 'image',
    params: [{ id: 'keepIcc', label: 'Keep colour profile (ICC)', kind: 'bool', default: true, help: 'Keeps colours accurate. Turn off to remove every optional block.' }],
    run: (f, p) => {
      const fmt = detectFormat(f.bytes);
      const fn = fmt === 'JPEG' ? stripJpeg : fmt === 'PNG' ? stripPng : fmt === 'WebP' ? stripWebp : null;
      if (!fn) fail('UNSUPPORTED', 'Choose a JPEG, PNG or WebP image. GIF files rarely carry metadata.');
      const { bytes } = fn(f.bytes, { keepIcc: p.keepIcc });
      return file(outName(f.name, '-clean', fmt === 'JPEG' ? 'jpg' : fmt.toLowerCase()), { JPEG: 'image/jpeg', PNG: 'image/png', WebP: 'image/webp' }[fmt], bytes);
    },
    examples: [
      { input: jpegFile, check: (o) => o.name === 'photo-clean.jpg' && o.bytes.length === b64(EXIF_JPEG).length - (0x018a + 2) && !inspectImage(o.bytes).metadata.exif && jpegInfo(o.bytes).width === 4 },
      { input: pngFile, check: (o) => o.name === 'note-clean.png' && parsePng(o.bytes).chunks.map((c) => c.type).join(',') === 'IHDR,IDAT,IEND' },
      { input: () => file('cut.jpg', 'image/jpeg', Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0x40, 0x00, 1, 2, 3)), error: 'INPUT' },
    ] }),

  // ---- Canvas tools (browser-tested) ----
  canvasTool({ id: 'image.resize', slug: 'resize-image', title: 'Resize image', summary: 'Scale an image by longest edge, width, height, exact box or percentage, keeping proportions and never upscaling unless asked.', tags: ['resize', 'scale', 'social', 'batch'],
    params: [
      { id: 'mode', label: 'Resize by', kind: 'enum', default: 'max-edge', options: [{ value: 'max-edge', label: 'Longest edge' }, { value: 'width', label: 'Width' }, { value: 'height', label: 'Height' }, { value: 'exact', label: 'Width × height box' }, { value: 'percent', label: 'Percentage' }] },
      { id: 'size', label: 'Longest edge (px)', kind: 'int', default: 1600, min: 1, max: 16384 },
      { id: 'width', label: 'Width (px)', kind: 'int', default: 1080, min: 1, max: 16384 },
      { id: 'height', label: 'Height (px)', kind: 'int', default: 1080, min: 1, max: 16384 },
      { id: 'percent', label: 'Percentage', kind: 'number', default: 50, min: 1, max: 400 },
      { id: 'keepAspect', label: 'Keep proportions (box mode)', kind: 'bool', default: true },
      { id: 'noUpscale', label: 'Never enlarge', kind: 'bool', default: true },
      FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => {
      let box;
      return transform(f, p, {
        width: (b) => (box = fitBox(b.width, b.height, p)).width, height: () => box.height,
        suffix: (w, h) => `-${w}x${h}`, draw: (g, b, W, H) => drawScaled(g, b, 0, 0, b.width, b.height, 0, 0, W, H) });
    } }),
  canvasTool({ id: 'image.convert', slug: 'convert-image-format', title: 'Convert image format', summary: 'Convert PNG, JPEG, WebP or GIF to PNG, JPEG or WebP. Transparent areas are filled with your colour when saving JPEG.', tags: ['convert', 'png', 'jpeg', 'webp', 'batch'],
    params: [{ id: 'format', label: 'Convert to', kind: 'enum', default: 'jpeg', options: [{ value: 'jpeg', label: 'JPEG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }] }, QUALITY_PARAM,
      { id: 'background', label: 'Background for JPEG', kind: 'string', default: '#ffffff', maxLength: 20, help: 'Hex colour used behind transparent pixels when the output is JPEG.' }],
    run: async (f, p) => {
      const bg = p.format === 'jpeg' ? (parseColor(p.background) || '#ffffff') : null;
      return transform(f, p, { width: (b) => b.width, height: (b) => b.height, fill: bg, suffix: '', draw: (g, b) => g.drawImage(b, 0, 0) });
    } }),
  canvasTool({ id: 'image.compress', slug: 'compress-image', title: 'Compress image', summary: 'Re-save an image as JPEG or WebP at a chosen quality, optionally capping its size. Keeps the original if it is already smaller.', tags: ['compress', 'optimize', 'file size', 'batch'],
    params: [{ id: 'format', label: 'Save as', kind: 'enum', default: 'jpeg', options: [{ value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }] },
      { id: 'quality', label: 'Quality', kind: 'int', default: 75, min: 1, max: 100 },
      { id: 'maxEdge', label: 'Limit longest edge (px, 0 = keep)', kind: 'int', default: 0, min: 0, max: 16384 }],
    run: async (f, p) => {
      let box;
      const out = await transform(f, p, {
        width: (b) => (box = p.maxEdge ? fitBox(b.width, b.height, { mode: 'max-edge', size: p.maxEdge }) : { width: b.width, height: b.height }).width, height: () => box.height,
        suffix: '-compressed', draw: (g, b, W, H) => drawScaled(g, b, 0, 0, b.width, b.height, 0, 0, W, H) });
      return out.bytes.length < f.bytes.length ? out : file(f.name, f.mime, f.bytes);
    } }),
  canvasTool({ id: 'image.rotate', slug: 'rotate-image', title: 'Rotate image', summary: 'Rotate an image 90° clockwise, 180° or 90° counter-clockwise. Camera orientation is applied first, then baked in.', tags: ['rotate', 'orientation', 'batch'],
    params: [{ id: 'angle', label: 'Rotation', kind: 'enum', default: '90', options: [{ value: '90', label: '90° clockwise' }, { value: '180', label: '180°' }, { value: '270', label: '90° counter-clockwise' }] }, FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => {
      const deg = Number(p.angle);
      return transform(f, p, { width: (b) => rotatedSize(b.width, b.height, deg).width, height: (b) => rotatedSize(b.width, b.height, deg).height, suffix: `-rotated${deg}`,
        draw: (g, b, W, H) => { g.translate(W / 2, H / 2); g.rotate(deg * Math.PI / 180); g.drawImage(b, -b.width / 2, -b.height / 2); } });
    } }),
  canvasTool({ id: 'image.flip', slug: 'flip-image', title: 'Flip or mirror image', summary: 'Mirror an image horizontally (left–right) or flip it vertically (upside down) without changing its size.', tags: ['flip', 'mirror', 'batch'],
    params: [{ id: 'direction', label: 'Direction', kind: 'enum', default: 'horizontal', options: [{ value: 'horizontal', label: 'Horizontal (mirror)' }, { value: 'vertical', label: 'Vertical (upside down)' }] }, FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => transform(f, p, { width: (b) => b.width, height: (b) => b.height, suffix: p.direction === 'horizontal' ? '-mirrored' : '-flipped',
      draw: (g, b, W, H) => { if (p.direction === 'horizontal') { g.translate(W, 0); g.scale(-1, 1); } else { g.translate(0, H); g.scale(1, -1); } g.drawImage(b, 0, 0); } }) }),
  canvasTool({ id: 'image.crop-aspect', slug: 'crop-image-to-aspect-ratio', title: 'Crop to aspect ratio', summary: 'Crop the largest possible area with a chosen aspect ratio (1:1, 4:5, 9:16, 16:9 or custom), anchored at the centre or an edge.', tags: ['crop', 'aspect ratio', 'social', 'batch'],
    params: [{ id: 'ratio', label: 'Aspect ratio', kind: 'enum', default: '1:1', options: RATIO_OPTIONS }, { id: 'custom', label: 'Custom ratio', kind: 'string', default: '21:9', maxLength: 20 },
      { id: 'anchor', label: 'Keep', kind: 'enum', default: 'center', options: [{ value: 'center', label: 'Centre' }, { value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }] }, FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => {
      const [rw, rh] = ratioOf(p);
      let r;
      return transform(f, p, { width: (b) => (r = cropRect(b.width, b.height, rw, rh, p.anchor)).width, height: () => r.height, suffix: (w, h) => `-${w}x${h}`,
        draw: (g, b) => g.drawImage(b, r.x, r.y, r.width, r.height, 0, 0, r.width, r.height) });
    } }),
  canvasTool({ id: 'image.pad-aspect', slug: 'pad-image-to-aspect-ratio', title: 'Fit image on a square or ratio canvas', summary: 'Place the whole image on a background of a chosen aspect ratio without cropping, for social posts and product shots.', tags: ['pad', 'square', 'social', 'batch'],
    params: [{ id: 'ratio', label: 'Canvas ratio', kind: 'enum', default: '1:1', options: RATIO_OPTIONS }, { id: 'custom', label: 'Custom ratio', kind: 'string', default: '1.91:1', maxLength: 20 },
      { id: 'background', label: 'Background', kind: 'string', default: '#ffffff', maxLength: 20, help: 'Hex colour, or "transparent" (PNG/WebP only).' },
      { id: 'margin', label: 'Extra margin (% of longer side)', kind: 'int', default: 0, min: 0, max: 40 }, FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => {
      const [rw, rh] = ratioOf(p);
      const bg = parseColor(p.background);
      let r;
      return transform(f, p, { width: (b) => (r = padRect(b.width, b.height, rw, rh, p.margin)).width, height: () => r.height, fill: bg, suffix: (w, h) => `-${w}x${h}`,
        draw: (g, b) => g.drawImage(b, r.x, r.y) });
    } }),
  canvasTool({ id: 'image.grayscale', slug: 'image-to-grayscale', title: 'Black and white image', summary: 'Convert an image to grayscale using standard luminance weights, keeping transparency.', tags: ['grayscale', 'black and white', 'filter', 'batch'],
    params: [FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => transform(f, p, { width: (b) => b.width, height: (b) => b.height, suffix: '-bw', draw: (g, b) => g.drawImage(b, 0, 0),
      after: (g, W, H) => { const d = g.getImageData(0, 0, W, H); adjustPixels(d.data, { grayscale: true }); g.putImageData(d, 0, 0); } }) }),
  canvasTool({ id: 'image.adjust', slug: 'adjust-image-colors', title: 'Brightness, contrast and saturation', summary: 'Adjust brightness, contrast and colour saturation in percent (100 = unchanged), with the same maths as CSS filters.', tags: ['brightness', 'contrast', 'saturation', 'filter', 'batch'],
    params: [{ id: 'brightness', label: 'Brightness %', kind: 'int', default: 100, min: 0, max: 300 }, { id: 'contrast', label: 'Contrast %', kind: 'int', default: 100, min: 0, max: 300 },
      { id: 'saturation', label: 'Saturation %', kind: 'int', default: 100, min: 0, max: 300 }, FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => transform(f, p, { width: (b) => b.width, height: (b) => b.height, suffix: '-adjusted', draw: (g, b) => g.drawImage(b, 0, 0),
      after: (g, W, H) => { const d = g.getImageData(0, 0, W, H); adjustPixels(d.data, { brightness: p.brightness / 100, contrast: p.contrast / 100, saturation: p.saturation / 100 }); g.putImageData(d, 0, 0); } }) }),
  canvasTool({ id: 'image.border', slug: 'add-image-border', title: 'Add border to image', summary: 'Surround an image with a solid border of any colour and thickness; the image itself is not scaled.', tags: ['border', 'frame', 'batch'],
    params: [{ id: 'width', label: 'Border width (px)', kind: 'int', default: 20, min: 1, max: 4000 }, { id: 'color', label: 'Border colour', kind: 'string', default: '#ffffff', maxLength: 20 }, FORMAT_PARAM, QUALITY_PARAM],
    run: async (f, p) => {
      const color = parseColor(p.color);
      return transform(f, p, { width: (b) => b.width + 2 * p.width, height: (b) => b.height + 2 * p.width, fill: color, suffix: '-border', draw: (g, b) => g.drawImage(b, p.width, p.width) });
    } }),
  canvasTool({ id: 'image.favicons', slug: 'favicon-generator', title: 'Favicon set generator', summary: 'Make favicon.ico plus 16, 32, 48, 180, 192 and 512 px PNG icons and the matching HTML link tags from one image.', tags: ['favicon', 'icon', 'web', 'pwa'],
    output: 'file[]',
    params: [{ id: 'fit', label: 'Non-square images', kind: 'enum', default: 'pad', options: [{ value: 'pad', label: 'Fit whole image (pad)' }, { value: 'crop', label: 'Crop centre square' }] },
      { id: 'background', label: 'Background', kind: 'string', default: 'transparent', maxLength: 20, help: 'Hex colour or "transparent". The Apple touch icon always gets an opaque background.' }],
    run: async (f, p, ctx) => {
      const bg = parseColor(p.background);
      const { bmp } = await decode(f);
      try {
        const src = p.fit === 'crop' ? cropRect(bmp.width, bmp.height, 1, 1) : { x: 0, y: 0, width: bmp.width, height: bmp.height };
        const out = [];
        const pngs = new Map();
        for (const [size, name] of FAVICON_SIZES) {
          ctx?.check?.();
          const fill = size === 180 ? (bg || '#ffffff') : bg;
          const { c, g } = surface(size, size, fill);
          const k = size / Math.max(src.width, src.height);
          const dw = Math.max(1, Math.round(src.width * k)), dh = Math.max(1, Math.round(src.height * k));
          drawScaled(g, bmp, src.x, src.y, src.width, src.height, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2), dw, dh);
          const png = await encode(c, FORMATS.png);
          pngs.set(size, png);
          out.push(file(name, 'image/png', png));
        }
        out.unshift(file('favicon.ico', 'image/x-icon', pngsToIco([16, 32, 48].map((s) => ({ png: pngs.get(s) })))));
        const html = ['<link rel="icon" href="/favicon.ico" sizes="48x48">', '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">', '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">', '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">', '<!-- In your web app manifest: android-chrome-192x192.png and android-chrome-512x512.png -->', ''].join('\n');
        out.push(file('favicon-links.html', 'text/html', utf8.encode(html)));
        return out;
      } finally { bmp.close?.(); }
    } }),
  canvasTool({ id: 'image.to-pdf', slug: 'convert-images-to-pdf', title: 'Images to PDF', summary: 'Combine images into one PDF, one per page, fitted to A4, Letter or the image size. Plain JPEGs are embedded without re-compression.', tags: ['pdf', 'scan', 'documents', 'combine'],
    input: 'image[]', output: 'pdf',
    params: [{ id: 'page', label: 'Page size', kind: 'enum', default: 'a4', options: [{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }, { value: 'fit', label: 'Same as image (96 dpi)' }] },
      { id: 'orientation', label: 'Orientation', kind: 'enum', default: 'auto', options: [{ value: 'auto', label: 'Automatic per image' }, { value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }] },
      { id: 'margin', label: 'Margin (mm)', kind: 'int', default: 10, min: 0, max: 50 }, { id: 'quality', label: 'JPEG quality for converted images', kind: 'int', default: 90, min: 30, max: 100 }],
    run: async (images, p, ctx) => {
      if (!images.length) fail('INPUT', 'Choose one or more images.');
      const pages = [];
      for (const [i, img] of images.entries()) {
        ctx?.check?.(); ctx?.progress?.(i / images.length);
        let direct = false;
        if (detectFormat(img.bytes) === 'JPEG') {
          try {
            const info = inspectImage(img.bytes);
            checkDims(info.width, info.height);
            direct = info.precision === 8 && (info.components === 1 || info.components === 3) && [0xc0, 0xc1, 0xc2].includes(jpegInfo(img.bytes).sof) && (!info.orientation || info.orientation === 1) && !info.truncated;
          } catch (e) { if (e && e.code === 'LIMIT') throw e; }
        }
        if (direct) { pages.push({ jpeg: img.bytes }); continue; }
        const { bmp } = await decode(img);
        try {
          const { c, g } = surface(bmp.width, bmp.height, '#ffffff');
          g.drawImage(bmp, 0, 0);
          pages.push({ jpeg: await encode(c, FORMATS.jpeg, p.quality / 100) });
        } finally { bmp.close?.(); }
      }
      return file('river-images.pdf', 'application/pdf', jpegsToPdf(pages, { page: p.page, orientation: p.orientation, margin: p.margin * 72 / 25.4 }));
    } }),
];
