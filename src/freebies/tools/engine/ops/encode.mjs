// Encoding, escaping, hashing and checksums. Pure functions; SHA/HMAC use Web Crypto (async, still deterministic).
// Exports reusable primitives (crc32, md5, base64, hex, punycode) for other ops modules.
import { defineTool, fail, file, requireText, safeName, sniff, utf8 } from '../core.mjs';

const t = (spec) => defineTool({ category: 'encode', version: 1, permissions: [], deterministic: true, input: 'text', output: 'text', ...spec });
const FILE_IN = { input: 'file', permissions: ['read-selected-files'] };
const fileOf = (name, mime, text) => async () => file(name, mime, utf8.encode(text));

// ---------------------------------------------------------------------------------------
// Bytes <-> text helpers

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
export function toHex(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) s += HEX[bytes[i]]; return s; }

/** Strict UTF-8 decode; fails with an INPUT error that names the alternative. */
function decodeUtf8(bytes, hint) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return fail('INPUT', `The decoded bytes are not valid UTF-8 text.${hint ? ' ' + hint : ''}`); }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64URL = B64.slice(0, 62) + '-_';
const B64_INDEX = (() => { const m = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) m[B64.charCodeAt(i)] = i; m[45] = 62; m[95] = 63; return m; })();

/** RFC 4648 Base64 (standard or URL-safe alphabet). */
export function base64Encode(bytes, { url = false, pad = !url } = {}) {
  const A = url ? B64URL : B64;
  const parts = [];
  let chunk = '', i = 0;
  const n = bytes.length;
  for (; i + 2 < n; i += 3) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chunk += A[v >> 18] + A[(v >> 12) & 63] + A[(v >> 6) & 63] + A[v & 63];
    if (chunk.length >= 65536) { parts.push(chunk); chunk = ''; }
  }
  if (n - i === 1) { const v = bytes[i] << 16; chunk += A[v >> 18] + A[(v >> 12) & 63] + (pad ? '==' : ''); }
  else if (n - i === 2) { const v = (bytes[i] << 16) | (bytes[i + 1] << 8); chunk += A[v >> 18] + A[(v >> 12) & 63] + A[(v >> 6) & 63] + (pad ? '=' : ''); }
  parts.push(chunk);
  return parts.join('');
}

/** Decode standard or URL-safe Base64; whitespace ignored, padding optional. */
export function base64Decode(input) {
  const s = String(input).replace(/\s+/g, '');
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === 61) end--;
  if (s.length - end > 2 || (s.length !== end && s.length % 4 !== 0)) fail('INPUT', 'This is not valid Base64: the padding (=) is wrong.');
  if (end % 4 === 1) fail('INPUT', 'This is not valid Base64: the length is wrong (the text may be cut off).');
  const out = new Uint8Array(Math.floor(end * 3 / 4));
  let acc = 0, bits = 0, o = 0;
  for (let i = 0; i < end; i++) {
    const c = s.charCodeAt(i);
    const v = c < 128 ? B64_INDEX[c] : -1;
    if (v < 0) fail('INPUT', `This is not valid Base64: unexpected character at position ${i + 1} (spaces ignored).`);
    acc = ((acc << 6) | v) & 0xffffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; }
  }
  return out.subarray(0, o);
}

const EXT_BY_MIME = new Map([['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp'], ['image/gif', 'gif'], ['image/bmp', 'bmp'], ['image/avif', 'avif'], ['image/svg+xml', 'svg'],
  ['application/pdf', 'pdf'], ['audio/wav', 'wav'], ['audio/mpeg', 'mp3'], ['audio/ogg', 'ogg'], ['audio/flac', 'flac'], ['audio/mp4', 'm4a'], ['application/zip', 'zip'],
  ['text/plain', 'txt'], ['application/json', 'json'], ['text/html', 'html'], ['text/css', 'css'], ['text/csv', 'csv'], ['application/octet-stream', 'bin']]);
const MIME_RE = /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;

function percentDecodeBytes(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 37 && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; continue; }
    const cp = s.codePointAt(i);
    if (cp > 0xffff) i++;
    for (const b of utf8.encode(String.fromCodePoint(cp))) out.push(b);
  }
  return Uint8Array.from(out);
}

/** Parse `data:[mime][;base64],payload`; returns null when the text is not a data URL. */
export function parseDataUrl(text) {
  const s = String(text).trim();
  if (!/^data:/i.test(s)) return null;
  const comma = s.indexOf(',');
  if (comma < 0) fail('INPUT', 'This data URL has no comma before its data.');
  const meta = s.slice(5, comma).split(';').map((x) => x.trim());
  const isBase64 = meta.slice(1).some((x) => x.toLowerCase() === 'base64');
  const mime = MIME_RE.test(meta[0]) ? meta[0].toLowerCase() : null;
  const body = s.slice(comma + 1);
  return { mime, bytes: isBase64 ? base64Decode(body) : percentDecodeBytes(body) };
}

// ---------------------------------------------------------------------------------------
// Hashes and checksums

const CRC_TABLE = (() => { const tb = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tb[n] = c >>> 0; } return tb; })();
/** CRC-32 (IEEE 802.3 / zip / PNG). Pass the previous result as `seed` to continue over chunks. Returns an unsigned 32-bit number. */
export function crc32(bytes, seed = 0) {
  let c = (seed ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export const crc32Hex = (bytes) => crc32(bytes).toString(16).padStart(8, '0');

const MD5_K = Uint32Array.from([0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501, 0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8, 0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70, 0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1, 0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391]);
const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];

/** RFC 1321 MD5 as lowercase hex. Broken for security; use only for legacy checksums. */
export function md5(bytes) {
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  const M = new Uint32Array(16);
  const block = (src, off) => {
    for (let i = 0; i < 16; i++) { const j = off + i * 4; M[i] = src[j] | (src[j + 1] << 8) | (src[j + 2] << 16) | (src[j + 3] << 24); }
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) & 15; } else { F = C ^ (B | ~D); g = (7 * i) & 15; }
      const s = MD5_S[(i >> 4) * 4 + (i & 3)];
      const x = (A + F + MD5_K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + ((x << s) | (x >>> (32 - s)))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  };
  const n = bytes.length, full = n - (n % 64);
  for (let off = 0; off < full; off += 64) block(bytes, off);
  const rest = n - full;
  const tail = new Uint8Array(rest < 56 ? 64 : 128);
  tail.set(bytes.subarray(full)); tail[rest] = 0x80;
  const lo = (n * 8) >>> 0, hi = Math.floor(n / 0x20000000) >>> 0, p = tail.length - 8;
  for (let k = 0; k < 4; k++) { tail[p + k] = (lo >>> (8 * k)) & 255; tail[p + 4 + k] = (hi >>> (8 * k)) & 255; }
  for (let off = 0; off < tail.length; off += 64) block(tail, off);
  let out = '';
  for (const w of [a0, b0, c0, d0]) for (let k = 0; k < 4; k++) out += HEX[(w >>> (8 * k)) & 255];
  return out;
}

function subtle() {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) fail('UNSUPPORTED', 'Web Crypto hashing is not available here. Open the page over HTTPS in a current browser.');
  return s;
}
/** SHA digest via Web Crypto. alg: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'. */
export async function sha(alg, bytes) { return new Uint8Array(await subtle().digest(alg, bytes)); }

const SHA_OPTIONS = ['SHA-256', 'SHA-1', 'SHA-384', 'SHA-512'].map((v) => ({ value: v, label: v }));
const OUT_FORMAT = { id: 'format', label: 'Output', kind: 'enum', default: 'hex', options: [{ value: 'hex', label: 'Hex (lowercase)' }, { value: 'HEX', label: 'Hex (uppercase)' }, { value: 'base64', label: 'Base64' }] };
const formatDigest = (bytes, f) => f === 'base64' ? base64Encode(bytes) : f === 'HEX' ? toHex(bytes).toUpperCase() : toHex(bytes);

/** Compute a named digest of bytes as lowercase hex. */
export async function digestHex(alg, bytes) {
  if (alg === 'MD5') return md5(bytes);
  if (alg === 'CRC32') return crc32Hex(bytes);
  return toHex(await sha(alg, bytes));
}
const BY_HEX_LENGTH = new Map([[8, 'CRC32'], [32, 'MD5'], [40, 'SHA-1'], [64, 'SHA-256'], [96, 'SHA-384'], [128, 'SHA-512']]);

// ---------------------------------------------------------------------------------------
// HTML entities

const LATIN1_NAMES = ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest ' +
  'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig ' +
  'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml').split(' ');
const ENTITIES = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ...LATIN1_NAMES.map((n, i) => [n, String.fromCharCode(0xa0 + i)]),
  ['OElig', 'Œ'], ['oelig', 'œ'], ['Scaron', 'Š'], ['scaron', 'š'], ['Yuml', 'Ÿ'], ['fnof', 'ƒ'], ['circ', 'ˆ'], ['tilde', '˜'], ['ensp', '\u2002'], ['emsp', '\u2003'], ['thinsp', '\u2009'],
  ['zwnj', '\u200c'], ['zwj', '\u200d'], ['lrm', '\u200e'], ['rlm', '\u200f'], ['ndash', '–'], ['mdash', '—'], ['lsquo', '‘'], ['rsquo', '’'], ['sbquo', '‚'], ['ldquo', '“'], ['rdquo', '”'],
  ['bdquo', '„'], ['dagger', '†'], ['Dagger', '‡'], ['bull', '•'], ['hellip', '…'], ['permil', '‰'], ['prime', '′'], ['Prime', '″'], ['lsaquo', '‹'], ['rsaquo', '›'], ['euro', '€'], ['trade', '™'],
  ['larr', '←'], ['uarr', '↑'], ['rarr', '→'], ['darr', '↓'], ['harr', '↔'], ['minus', '−'], ['infin', '∞'], ['ne', '≠'], ['le', '≤'], ['ge', '≥'], ['asymp', '≈'], ['equiv', '≡'], ['sum', '∑'], ['radic', '√'], ['hearts', '♥']]);
// HTML numeric references in 0x80-0x9F are interpreted as Windows-1252 (WHATWG HTML spec).
const C1_MAP = new Map([[0x80, 0x20ac], [0x82, 0x201a], [0x83, 0x192], [0x84, 0x201e], [0x85, 0x2026], [0x86, 0x2020], [0x87, 0x2021], [0x88, 0x2c6], [0x89, 0x2030], [0x8a, 0x160], [0x8b, 0x2039], [0x8c, 0x152], [0x8e, 0x17d],
  [0x91, 0x2018], [0x92, 0x2019], [0x93, 0x201c], [0x94, 0x201d], [0x95, 0x2022], [0x96, 0x2013], [0x97, 0x2014], [0x98, 0x2dc], [0x99, 0x2122], [0x9a, 0x161], [0x9b, 0x203a], [0x9c, 0x153], [0x9e, 0x17e], [0x9f, 0x178]]);
export function decodeEntities(s) {
  return s.replace(/&(#[xX][0-9a-fA-F]{1,8}|#[0-9]{1,10}|[A-Za-z][A-Za-z0-9]{1,31});/g, (m, body) => {
    if (body[0] !== '#') return ENTITIES.has(body) ? ENTITIES.get(body) : m;
    let cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    if (C1_MAP.has(cp)) cp = C1_MAP.get(cp);
    if (!(cp > 0 && cp <= 0x10ffff) || (cp >= 0xd800 && cp <= 0xdfff)) return '\ufffd';
    return String.fromCodePoint(cp);
  });
}

// ---------------------------------------------------------------------------------------
// Escapes

const NAMED_ESC = { '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f', '\v': '\\v' };
function escapeJs(s, quote) {
  return s.replace(/[\\'"\u0000-\u001f\u007f\u2028\u2029]/g, (c) => {
    if (c === '\\') return '\\\\';
    if (c === '"' || c === "'") return c === quote ? '\\' + c : c;
    if (NAMED_ESC[c]) return NAMED_ESC[c];
    const code = c.charCodeAt(0);
    return code < 256 ? '\\x' + HEX[code] : '\\u' + code.toString(16).padStart(4, '0');
  });
}
const SIMPLE_UNESC = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '\\': '\\', '"': '"', "'": "'", '/': '/', '`': '`', $: '$' };
/** Parse JSON/JavaScript string escapes. Unknown escapes are rejected with their position. */
export function unescapeString(input) {
  let s = input;
  if (s.length >= 2 && /^["'`]$/.test(s[0]) && s[s.length - 1] === s[0]) s = s.slice(1, -1);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '\\') { out += c; continue; }
    const n = s[++i];
    if (n === undefined) fail('INPUT', 'The text ends with a lone backslash.');
    if (n in SIMPLE_UNESC && Object.prototype.hasOwnProperty.call(SIMPLE_UNESC, n)) { out += SIMPLE_UNESC[n]; continue; }
    if (n === '0' && !/[0-9]/.test(s[i + 1] || '')) { out += '\0'; continue; }
    if (n === '\n') continue;
    if (n === '\r') { if (s[i + 1] === '\n') i++; continue; }
    if (n === 'x') { const h = s.slice(i + 1, i + 3); if (!/^[0-9a-fA-F]{2}$/.test(h)) fail('INPUT', `Invalid \\x escape at position ${i}.`); out += String.fromCharCode(parseInt(h, 16)); i += 2; continue; }
    if (n === 'u') {
      if (s[i + 1] === '{') {
        const close = s.indexOf('}', i + 2);
        const h = close < 0 ? '' : s.slice(i + 2, close);
        if (!/^[0-9a-fA-F]{1,6}$/.test(h) || parseInt(h, 16) > 0x10ffff) fail('INPUT', `Invalid \\u{…} escape at position ${i}.`);
        out += String.fromCodePoint(parseInt(h, 16)); i = close; continue;
      }
      const h = s.slice(i + 1, i + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(h)) fail('INPUT', `Invalid \\u escape at position ${i}; it needs four hex digits.`);
      out += String.fromCharCode(parseInt(h, 16)); i += 4; continue;
    }
    fail('INPUT', `Unknown escape \\${n} at position ${i}.`);
  }
  return out;
}

function unicodeEscape(s, style, escapeAscii) {
  if (style === 'codepoint') return [...s].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ');
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp < 128 && !escapeAscii) { out += ch; continue; }
    if (style === 'es6') out += '\\u{' + cp.toString(16) + '}';
    else if (style === 'python') out += cp > 0xffff ? '\\U' + cp.toString(16).padStart(8, '0') : '\\u' + cp.toString(16).padStart(4, '0');
    else for (let k = 0; k < ch.length; k++) out += '\\u' + ch.charCodeAt(k).toString(16).padStart(4, '0');
  }
  return out;
}
function unicodeUnescape(s) {
  const cp = (h, at) => { const v = parseInt(h, 16); if (v > 0x10ffff) fail('INPUT', `U+${h.toUpperCase()} is beyond the last Unicode code point (near position ${at + 1}).`); return v; };
  if (/^\s*U\+[0-9A-Fa-f]{4,6}(?:[\s,]+U\+[0-9A-Fa-f]{4,6})*\s*$/.test(s)) return String.fromCodePoint(...s.match(/[0-9A-Fa-f]{4,6}/g).map((h, i) => cp(h, i)));
  return s.replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\U([0-9a-fA-F]{8})|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|U\+([0-9A-Fa-f]{4,6})/g, (m, a, b, c, d, e, at) => {
    if (c || d) return String.fromCharCode(parseInt(c || d, 16));
    return String.fromCodePoint(cp(a || b || e, at));
  });
}

// ---------------------------------------------------------------------------------------
// Quoted-printable (RFC 2045 §6.7)

function qpEncode(text, eol) {
  return text.split(/\r\n|\n|\r/).map((line) => {
    const b = utf8.encode(line);
    const toks = [];
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      const last = i === b.length - 1;
      toks.push((c >= 33 && c <= 126 && c !== 61) || ((c === 32 || c === 9) && !last) ? String.fromCharCode(c) : '=' + HEX[c].toUpperCase());
    }
    const out = [];
    let cur = '';
    for (const tk of toks) { if (cur.length + tk.length > 75) { out.push(cur + '='); cur = ''; } cur += tk; }
    out.push(cur);
    return out.join(eol);
  }).join(eol);
}
function qpDecode(text, charset) {
  const src = text.split(/\r\n|\n|\r/).map((l) => l.replace(/[ \t]+$/, ''));
  const bytes = [];
  src.forEach((line, li) => {
    let soft = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '=') {
        if (i === line.length - 1) { soft = true; break; }
        const h = line.slice(i + 1, i + 3);
        if (!/^[0-9A-Fa-f]{2}$/.test(h)) fail('INPUT', `Line ${li + 1}: "=" must be followed by two hex digits or end the line.`);
        bytes.push(parseInt(h, 16)); i += 2; continue;
      }
      const cp = line.codePointAt(i);
      if (cp > 0xffff) i++;
      for (const x of utf8.encode(String.fromCodePoint(cp))) bytes.push(x);
    }
    if (!soft && li < src.length - 1) bytes.push(10);
  });
  const u = Uint8Array.from(bytes);
  return charset === 'windows-1252' ? new TextDecoder('windows-1252').decode(u) : decodeUtf8(u, 'Try the Windows-1252 / Latin-1 character set option.');
}

// ---------------------------------------------------------------------------------------
// Punycode (RFC 3492) and IDN domains

const PB = 36, TMIN = 1, TMAX = 26, SKEW = 38, DAMP = 700, MAXINT = 0x7fffffff;
function adapt(delta, numPoints, first) {
  delta = first ? Math.floor(delta / DAMP) : delta >> 1;
  delta += Math.floor(delta / numPoints);
  let k = 0;
  while (delta > ((PB - TMIN) * TMAX) >> 1) { delta = Math.floor(delta / (PB - TMIN)); k += PB; }
  return k + Math.floor((PB - TMIN + 1) * delta / (delta + SKEW));
}
const digitChar = (d) => String.fromCharCode(d < 26 ? 97 + d : 22 + d);
const digitValue = (c) => (c >= 48 && c <= 57 ? c - 22 : c >= 65 && c <= 90 ? c - 65 : c >= 97 && c <= 122 ? c - 97 : PB);
const thresh = (k, bias) => (k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias);

/** Encode a Unicode string to raw Punycode (no `xn--` prefix). */
export function punycodeEncode(str) {
  const cps = Array.from(str, (c) => c.codePointAt(0));
  let out = cps.filter((c) => c < 128).map((c) => String.fromCharCode(c)).join('');
  const b = out.length;
  let h = b, n = 128, delta = 0, bias = 72;
  if (b > 0) out += '-';
  while (h < cps.length) {
    let m = Infinity;
    for (const c of cps) if (c >= n && c < m) m = c;
    delta += (m - n) * (h + 1);
    if (delta > MAXINT) fail('LIMIT', 'This label is too long to encode.');
    n = m;
    for (const c of cps) {
      if (c < n) delta++;
      if (c === n) {
        let q = delta;
        for (let k = PB; ; k += PB) {
          const tt = thresh(k, bias);
          if (q < tt) break;
          out += digitChar(tt + (q - tt) % (PB - tt));
          q = Math.floor((q - tt) / (PB - tt));
        }
        out += digitChar(q);
        bias = adapt(delta, h + 1, h === b);
        delta = 0; h++;
      }
    }
    delta++; n++;
  }
  return out;
}

/** Decode raw Punycode (no `xn--` prefix) to Unicode. */
export function punycodeDecode(input) {
  const bad = () => fail('INPUT', `"${input.slice(0, 80)}" is not valid Punycode.`);
  const basic = Math.max(0, input.lastIndexOf('-'));
  const out = [];
  for (let j = 0; j < basic; j++) { const c = input.charCodeAt(j); if (c >= 128) bad(); out.push(c); }
  let n = 128, bias = 72, i = 0;
  for (let idx = basic > 0 ? basic + 1 : 0; idx < input.length;) {
    const oldi = i;
    let w = 1;
    for (let k = PB; ; k += PB) {
      if (idx >= input.length) bad();
      const d = digitValue(input.charCodeAt(idx++));
      if (d >= PB) bad();
      i += d * w;
      if (i > MAXINT) bad();
      const tt = thresh(k, bias);
      if (d < tt) break;
      w *= PB - tt;
      if (w > MAXINT) bad();
    }
    const len = out.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    i %= len;
    if (n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) bad();
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

const DOT_RE = /[.\u3002\uff0e\uff61]/;
function mapDomainLines(s, fn) {
  return requireText(s, 1_000_000).split(/\r\n|\n|\r/).map((raw) => {
    const line = raw.trim();
    if (!line) return '';
    const at = line.lastIndexOf('@');
    const local = at >= 0 ? line.slice(0, at + 1) : '';
    const domain = at >= 0 ? line.slice(at + 1) : line;
    if (domain.length > 1000) fail('LIMIT', 'Domain names are at most 253 characters.');
    return local + domain.split(DOT_RE).map(fn).join('.');
  }).join('\n');
}
export function domainToAscii(label) {
  const l = label.normalize('NFC').toLowerCase();
  if (/^[\x00-\x7f]*$/.test(l)) return l;
  const enc = 'xn--' + punycodeEncode(l);
  if (enc.length > 63) fail('INPUT', `The label "${label.slice(0, 40)}" is longer than 63 characters once encoded.`);
  return enc;
}
export function domainToUnicode(label) {
  return /^xn--/i.test(label) ? punycodeDecode(label.slice(4).toLowerCase()).normalize('NFC') : label;
}

// ---------------------------------------------------------------------------------------
// JWT

function decodeJwtPart(part, name) {
  let json;
  try { json = new TextDecoder('utf-8', { fatal: true }).decode(base64Decode(part)); } catch { fail('INPUT', `The JWT ${name} is not valid Base64url-encoded UTF-8.`); }
  let value;
  try { value = JSON.parse(json); } catch { fail('INPUT', `The JWT ${name} is not valid JSON.`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('INPUT', `The JWT ${name} must be a JSON object.`);
  return value;
}
function decodeJwt(s) {
  const token = requireText(s, 1_000_000).trim().replace(/^Bearer\s+/i, '');
  const parts = token.split('.');
  if (parts.length === 5) fail('UNSUPPORTED', 'This looks like an encrypted JWE (five parts); its payload cannot be read without the key.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !/^[A-Za-z0-9_\-.=]+$/.test(token)) fail('INPUT', 'A JWT has three Base64url parts separated by dots: header.payload.signature.');
  const header = decodeJwtPart(parts[0], 'header');
  const payload = decodeJwtPart(parts[1], 'payload');
  const lines = ['Signature: NOT verified. This tool only decodes; anyone can create a token with any claims.',
    `Algorithm (header "alg"): ${typeof header.alg === 'string' ? header.alg : 'Unknown'}${header.alg === 'none' ? ' (unsigned token)' : ''}`,
    `Signature part: ${parts[2] ? `${parts[2].length} characters` : 'empty'}`, '', 'Header:', JSON.stringify(header, null, 2), '', 'Payload:', JSON.stringify(payload, null, 2)];
  const times = [];
  for (const [k, label] of [['iat', 'Issued at'], ['nbf', 'Not before'], ['exp', 'Expires']]) {
    if (!Object.prototype.hasOwnProperty.call(payload, k)) continue;
    const v = payload[k];
    const d = typeof v === 'number' && Number.isFinite(v) ? new Date(v * 1000) : null;
    times.push(`${label} (${k}): ${d && !Number.isNaN(d.getTime()) ? `${v} → ${d.toISOString()}` : `${JSON.stringify(v)} (not a NumericDate)`}`);
  }
  if (times.length) lines.push('', 'Time claims (seconds since 1970-01-01 UTC, read from the token only; validity is not checked):', ...times);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------

const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const JWT_SAMPLE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

export const tools = [
  t({ id: 'encode.base64-encode', slug: 'base64-encode', title: 'Base64 encode', summary: 'Encode text (as UTF-8) to Base64 using the standard or URL-safe alphabet from RFC 4648.', tags: ['base64', 'developer', 'rfc4648'],
    params: [{ id: 'variant', label: 'Alphabet', kind: 'enum', default: 'standard', options: [{ value: 'standard', label: 'Standard (+/ with = padding)' }, { value: 'url', label: 'URL-safe (-_ without padding)' }] }],
    run: (s, p) => base64Encode(utf8.encode(requireText(s)), { url: p.variant === 'url' }),
    examples: [{ input: 'foobar', output: 'Zm9vYmFy' }, { input: 'fo', output: 'Zm8=' }, { input: 'café', output: 'Y2Fmw6k=' }, { input: '\u00ff\u00fe?', params: { variant: 'url' }, output: 'w7_Dvj8' }] }),
  t({ id: 'encode.base64-decode', slug: 'base64-decode', title: 'Base64 decode', summary: 'Decode standard or URL-safe Base64 back to UTF-8 text; spaces, line breaks and missing padding are tolerated.', tags: ['base64', 'developer', 'rfc4648'],
    run: (s) => decodeUtf8(base64Decode(requireText(s)), 'For images or other binary data use “Base64 to file”.'),
    examples: [{ input: 'Zm9vYg==', output: 'foob' }, { input: 'Y2Fmw6k', output: 'café' }, { input: 'w7_Dvj8', output: '\u00ff\u00fe?' }, { input: 'Zm9v!', error: 'INPUT' }, { input: '/w==', error: 'INPUT' }] }),
  t({ id: 'encode.file-to-base64', slug: 'file-to-base64', title: 'File to Base64 or data URL', summary: 'Encode any file as Base64 text or as a data: URL ready to paste into CSS, HTML or JSON.', tags: ['base64', 'data-url', 'file', 'web'], ...FILE_IN,
    params: [{ id: 'format', label: 'Format', kind: 'enum', default: 'data-url', options: [{ value: 'data-url', label: 'Data URL (data:mime;base64,…)' }, { value: 'base64', label: 'Plain Base64' }] }],
    limits: { maxInputBytes: 32 * 1024 * 1024 },
    run: (f, p) => { const b64 = base64Encode(f.bytes); if (p.format === 'base64') return b64; const declared = MIME_RE.test(f.mime || '') && f.mime !== 'application/octet-stream' ? f.mime.toLowerCase() : null; return `data:${declared || sniff(f.bytes).mime};base64,${b64}`; },
    examples: [{ input: fileOf('a.txt', 'text/plain', 'hi'), output: 'data:text/plain;base64,aGk=' }, { input: fileOf('a.bin', 'application/octet-stream', 'foobar'), params: { format: 'base64' }, output: 'Zm9vYmFy' }] }),
  t({ id: 'encode.base64-to-file', slug: 'base64-to-file', title: 'Base64 or data URL to file', summary: 'Turn Base64 text or a data: URL back into a downloadable file, detecting the file type from its bytes.', tags: ['base64', 'data-url', 'file'], output: 'file',
    params: [{ id: 'name', label: 'File name (without extension)', kind: 'string', default: 'decoded', maxLength: 100 }],
    run: (s, p) => {
      const parsed = parseDataUrl(requireText(s, 100_000_000)) || { mime: null, bytes: base64Decode(s) };
      if (!parsed.bytes.length) fail('INPUT', 'There is no data to decode.');
      const sniffed = sniff(parsed.bytes).mime;
      const mime = (sniffed === 'application/octet-stream' || sniffed === 'text/plain') && parsed.mime ? parsed.mime : sniffed;
      return file(safeName(`${p.name || 'decoded'}.${EXT_BY_MIME.get(mime) || 'bin'}`), mime, parsed.bytes);
    },
    examples: [{ input: 'data:image/png;base64,' + PNG_1PX, check: (o) => o.mime === 'image/png' && o.name === 'decoded.png' && o.bytes[1] === 0x50 },
      { input: 'aGVsbG8=', check: (o) => o.mime === 'text/plain' && o.name === 'decoded.txt' && utf8.decode(o.bytes) === 'hello' },
      { input: 'data:text/csv,a%2Cb%0A1%2C2', check: (o) => o.mime === 'text/csv' && o.name === 'decoded.csv' && utf8.decode(o.bytes) === 'a,b\n1,2' }, { input: '***', error: 'INPUT' }] }),
  t({ id: 'encode.url-encode', slug: 'url-encode', title: 'URL encode', summary: 'Percent-encode text for a URL component, a whole URL, or an HTML form body (spaces as +).', tags: ['url', 'percent-encoding', 'web', 'developer'],
    params: [{ id: 'mode', label: 'Mode', kind: 'enum', default: 'component', options: [{ value: 'component', label: 'Component (query value, path segment)' }, { value: 'full', label: 'Full URL (keeps : / ? # & =)' }, { value: 'form', label: 'Form (application/x-www-form-urlencoded)' }] }],
    run: (s, p) => { const x = requireText(s); try { return p.mode === 'full' ? encodeURI(x) : p.mode === 'form' ? new URLSearchParams([['', x]]).toString().slice(1) : encodeURIComponent(x); } catch { return fail('INPUT', 'The text contains a broken Unicode character (lone surrogate) that cannot be encoded.'); } },
    examples: [{ input: 'a b&c=d/é', output: 'a%20b%26c%3Dd%2F%C3%A9' }, { input: 'https://x.example/a b?q=1&r=é', params: { mode: 'full' }, output: 'https://x.example/a%20b?q=1&r=%C3%A9' }, { input: 'a b+c', params: { mode: 'form' }, output: 'a+b%2Bc' }] }),
  t({ id: 'encode.url-decode', slug: 'url-decode', title: 'URL decode', summary: 'Decode percent-encoded URL text back to readable characters, optionally treating + as a space.', tags: ['url', 'percent-encoding', 'web', 'developer'],
    params: [{ id: 'plus', label: 'Treat + as space (form data)', kind: 'bool', default: false }],
    run: (s, p) => { const x = p.plus ? requireText(s).replace(/\+/g, ' ') : requireText(s); try { return decodeURIComponent(x); } catch { return fail('INPUT', 'The text has a malformed % sequence (each % needs two hex digits forming valid UTF-8).'); } },
    examples: [{ input: 'a%20b%26c%3Dd%2F%C3%A9', output: 'a b&c=d/é' }, { input: 'a+b%2Bc', params: { plus: true }, output: 'a b+c' }, { input: '100%', error: 'INPUT' }, { input: '%E0%A4%A', error: 'INPUT' }] }),
  t({ id: 'encode.html-entities-encode', slug: 'html-entity-encode', title: 'HTML entity encode', summary: 'Escape & < > " and \' for safe HTML, optionally turning every non-ASCII character into a numeric entity.', tags: ['html', 'escape', 'web', 'security'],
    params: [{ id: 'mode', label: 'Encode', kind: 'enum', default: 'basic', options: [{ value: 'basic', label: 'Special characters only' }, { value: 'ascii', label: 'Special + all non-ASCII (&#x…;)' }] }],
    run: (s, p) => { const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }; let x = requireText(s).replace(/[&<>"']/g, (c) => map[c]); if (p.mode === 'ascii') x = x.replace(/[^\x00-\x7f]/gu, (c) => `&#x${c.codePointAt(0).toString(16).toUpperCase()};`); return x; },
    examples: [{ input: 'a<b & "c" é', output: 'a&lt;b &amp; &quot;c&quot; é' }, { input: "é'😀", params: { mode: 'ascii' }, output: '&#xE9;&#39;&#x1F600;' }] }),
  t({ id: 'encode.html-entities-decode', slug: 'html-entity-decode', title: 'HTML entity decode', summary: 'Convert HTML entities back to characters: numeric (&#233; &#xE9;), Latin-1 names and common typographic names.', tags: ['html', 'unescape', 'web'],
    run: (s) => decodeEntities(requireText(s)),
    examples: [{ input: '&lt;p&gt;Caf&eacute; &amp; &#8220;tea&#x201D; &copy; &unknown; &#150;', output: '<p>Café & “tea” © &unknown; –' }, { input: '&#0;&#xD800;&#1114112;', output: '\ufffd\ufffd\ufffd' }] }),
  t({ id: 'encode.hex-encode', slug: 'text-to-hex', title: 'Text to hex', summary: 'Show the UTF-8 bytes of text as hexadecimal, with an optional separator and letter case.', tags: ['hex', 'bytes', 'developer'],
    params: [{ id: 'separator', label: 'Separator', kind: 'enum', default: 'space', options: [{ value: 'space', label: 'Space' }, { value: 'none', label: 'None' }, { value: 'colon', label: 'Colon' }, { value: '0x', label: '0x prefix, comma' }] }, { id: 'upper', label: 'Uppercase letters', kind: 'bool', default: false }],
    run: (s, p) => { let h = Array.from(utf8.encode(requireText(s)), (b) => HEX[b]); if (p.upper) h = h.map((x) => x.toUpperCase()); return p.separator === 'none' ? h.join('') : p.separator === 'colon' ? h.join(':') : p.separator === '0x' ? h.map((x) => '0x' + x).join(', ') : h.join(' '); },
    examples: [{ input: 'Hi é', output: '48 69 20 c3 a9' }, { input: 'Hi', params: { separator: '0x', upper: true }, output: '0x48, 0x69' }] }),
  t({ id: 'encode.hex-decode', slug: 'hex-to-text', title: 'Hex to text', summary: 'Decode hexadecimal bytes to UTF-8 text; spaces, colons, commas and 0x or \\x prefixes are ignored.', tags: ['hex', 'bytes', 'developer'],
    run: (s) => { const h = requireText(s).replace(/0x|\\x/gi, '').replace(/[\s:,;-]+/g, ''); if (/[^0-9a-f]/i.test(h)) fail('INPUT', 'Hex can only contain 0-9 and a-f.'); if (h.length % 2) fail('INPUT', 'Hex needs an even number of digits (two per byte).');
      const b = new Uint8Array(h.length / 2); for (let i = 0; i < b.length; i++) b[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16); return decodeUtf8(b); },
    examples: [{ input: '48 69 20 c3 a9', output: 'Hi é' }, { input: '0x48,0x69', output: 'Hi' }, { input: '4g', error: 'INPUT' }, { input: '486', error: 'INPUT' }] }),
  t({ id: 'encode.binary-encode', slug: 'text-to-binary', title: 'Text to binary', summary: 'Show the UTF-8 bytes of text as 8-bit binary groups, a classic for teaching how computers store text.', tags: ['binary', 'bytes', 'education'],
    params: [{ id: 'separator', label: 'Separate bytes with a space', kind: 'bool', default: true }],
    run: (s, p) => Array.from(utf8.encode(requireText(s)), (b) => b.toString(2).padStart(8, '0')).join(p.separator ? ' ' : ''),
    examples: [{ input: 'Hi', output: '01001000 01101001' }, { input: 'é', params: { separator: false }, output: '1100001110101001' }] }),
  t({ id: 'encode.binary-decode', slug: 'binary-to-text', title: 'Binary to text', summary: 'Decode 8-bit binary groups (with or without spaces) back to UTF-8 text.', tags: ['binary', 'bytes', 'education'],
    run: (s) => { const x = requireText(s).replace(/\s+/g, ''); if (/[^01]/.test(x)) fail('INPUT', 'Binary can only contain 0 and 1.'); if (x.length % 8) fail('INPUT', 'Binary needs whole bytes: a multiple of 8 digits.');
      const b = new Uint8Array(x.length / 8); for (let i = 0; i < b.length; i++) b[i] = parseInt(x.slice(i * 8, i * 8 + 8), 2); return decodeUtf8(b); },
    examples: [{ input: '01001000 01101001', output: 'Hi' }, { input: '0100100', error: 'INPUT' }, { input: '0100100a', error: 'INPUT' }] }),
  t({ id: 'encode.unicode-escape', slug: 'unicode-escape', title: 'Unicode escape', summary: 'Escape characters as \\uXXXX (JavaScript/JSON), \\u{…} (ES2015), Python \\U, or list them as U+ code points.', tags: ['unicode', 'escape', 'developer'],
    params: [{ id: 'style', label: 'Style', kind: 'enum', default: 'js', options: [{ value: 'js', label: '\\uXXXX (JS, JSON, Java)' }, { value: 'es6', label: '\\u{X} (modern JS)' }, { value: 'python', label: '\\uXXXX / \\UXXXXXXXX (Python)' }, { value: 'codepoint', label: 'U+XXXX code points' }] },
      { id: 'escapeAscii', label: 'Also escape plain ASCII', kind: 'bool', default: false }],
    run: (s, p) => unicodeEscape(requireText(s), p.style, p.escapeAscii),
    examples: [{ input: 'aé😀', output: 'a\\u00e9\\ud83d\\ude00' }, { input: 'aé😀', params: { style: 'es6' }, output: 'a\\u{e9}\\u{1f600}' }, { input: 'é😀', params: { style: 'python' }, output: '\\u00e9\\U0001f600' }, { input: 'Hé😀', params: { style: 'codepoint' }, output: 'U+0048 U+00E9 U+1F600' }] }),
  t({ id: 'encode.unicode-unescape', slug: 'unicode-unescape', title: 'Unicode unescape', summary: 'Turn \\uXXXX, \\u{…}, \\UXXXXXXXX, \\xXX escapes and U+XXXX code points back into readable characters.', tags: ['unicode', 'unescape', 'developer'],
    run: (s) => unicodeUnescape(requireText(s)),
    examples: [{ input: 'a\\u00e9\\ud83d\\ude00 \\u{1f600} \\x41', output: 'aé😀 😀 A' }, { input: 'U+0048 U+00E9 U+1F600', output: 'Hé😀' }, { input: '\\u{110000}', error: 'INPUT' }] }),
  t({ id: 'encode.string-escape', slug: 'string-escape', title: 'JSON / JavaScript string escape', summary: 'Escape quotes, backslashes, line breaks and control characters so text can sit inside a JSON or JavaScript string.', tags: ['json', 'javascript', 'escape', 'developer'],
    params: [{ id: 'target', label: 'Target', kind: 'enum', default: 'json', options: [{ value: 'json', label: 'JSON string ("…")' }, { value: 'js-single', label: "JavaScript single-quoted ('…')" }, { value: 'js-double', label: 'JavaScript double-quoted ("…")' }] }, { id: 'wrap', label: 'Add surrounding quotes', kind: 'bool', default: false }],
    run: (s, p) => { const x = requireText(s); const q = p.target === 'js-single' ? "'" : '"'; const body = p.target === 'json' ? JSON.stringify(x).slice(1, -1) : escapeJs(x, q); return p.wrap ? q + body + q : body; },
    examples: [{ input: 'He said "hi"\n\\ \t', output: 'He said \\"hi\\"\\n\\\\ \\t' }, { input: "it's \"ok\"\u2028", params: { target: 'js-single', wrap: true }, output: "'it\\'s \"ok\"\\u2028'" }] }),
  t({ id: 'encode.string-unescape', slug: 'string-unescape', title: 'JSON / JavaScript string unescape', summary: 'Turn an escaped JSON or JavaScript string literal (\\n, \\", \\u00e9, \\x41, \\u{1F600}) back into plain text.', tags: ['json', 'javascript', 'unescape', 'developer'],
    run: (s) => unescapeString(requireText(s)),
    examples: [{ input: '"He said \\"hi\\"\\n\\\\ \\u00e9 \\u{1F600}"', output: 'He said "hi"\n\\ é 😀' }, { input: "it\\'s \\x41", output: "it's A" }, { input: 'bad \\q', error: 'INPUT' }, { input: 'bad \\u12', error: 'INPUT' }] }),
  t({ id: 'encode.qp-encode', slug: 'quoted-printable-encode', title: 'Quoted-printable encode', summary: 'Encode text as UTF-8 quoted-printable (RFC 2045), the email transfer encoding, with soft breaks at 76 characters.', tags: ['email', 'mime', 'rfc2045'],
    params: [{ id: 'eol', label: 'Line ending', kind: 'enum', default: 'crlf', options: [{ value: 'crlf', label: 'CRLF (email standard)' }, { value: 'lf', label: 'LF' }] }],
    run: (s, p) => qpEncode(requireText(s), p.eol === 'lf' ? '\n' : '\r\n'),
    examples: [{ input: 'café = 1 ', params: { eol: 'lf' }, output: 'caf=C3=A9 =3D 1=20' }, { input: 'x'.repeat(80), params: { eol: 'lf' }, output: 'x'.repeat(75) + '=\n' + 'x'.repeat(5) }] }),
  t({ id: 'encode.qp-decode', slug: 'quoted-printable-decode', title: 'Quoted-printable decode', summary: 'Decode quoted-printable email text (=C3=A9, soft line breaks) to readable UTF-8 or Windows-1252 text.', tags: ['email', 'mime', 'rfc2045'],
    params: [{ id: 'charset', label: 'Character set', kind: 'enum', default: 'utf-8', options: [{ value: 'utf-8', label: 'UTF-8' }, { value: 'windows-1252', label: 'Windows-1252 / Latin-1' }] }],
    run: (s, p) => qpDecode(requireText(s), p.charset),
    examples: [{ input: 'caf=C3=A9 =3D 1=20', output: 'café = 1 ' }, { input: 'soft=\r\nbreak\r\nnext', output: 'softbreak\nnext' }, { input: 'caf=E9', params: { charset: 'windows-1252' }, output: 'café' }, { input: 'a=ZZ', error: 'INPUT' }] }),
  t({ id: 'encode.punycode-encode', slug: 'punycode-encode', title: 'IDN domain to Punycode', summary: 'Convert international domain names (one per line, emails too) to their ASCII xn-- Punycode form per RFC 3492.', tags: ['domain', 'idn', 'punycode', 'dns'],
    run: (s) => mapDomainLines(s, domainToAscii),
    examples: [{ input: 'bücher', output: 'xn--bcher-kva' }, { input: 'München.de\nana@bücher.example', output: 'xn--mnchen-3ya.de\nana@xn--bcher-kva.example' }, { input: '他们为什么不说中文', output: 'xn--ihqwcrb4cv8a8dqg056pqjye' }] }),
  t({ id: 'encode.punycode-decode', slug: 'punycode-decode', title: 'Punycode to IDN domain', summary: 'Convert xn-- Punycode domain names (one per line) back to readable international characters.', tags: ['domain', 'idn', 'punycode', 'dns', 'security'],
    run: (s) => mapDomainLines(s, domainToUnicode),
    examples: [{ input: 'xn--bcher-kva', output: 'bücher' }, { input: 'xn--mnchen-3ya.de\nexample.com', output: 'münchen.de\nexample.com' }, { input: 'xn--ihqwcrb4cv8a8dqg056pqjye', output: '他们为什么不说中文' }, { input: 'xn--a-ecp.ru', check: (o) => o.length > 0 }, { input: 'xn--99999999999', error: 'INPUT' }] }),
  t({ id: 'encode.sha-text', slug: 'sha-hash-text', title: 'SHA hash of text', summary: 'Compute the SHA-256, SHA-1, SHA-384 or SHA-512 digest of text (UTF-8) with Web Crypto, as hex or Base64.', tags: ['hash', 'sha256', 'security', 'developer'],
    params: [{ id: 'algorithm', label: 'Algorithm', kind: 'enum', default: 'SHA-256', options: SHA_OPTIONS }, OUT_FORMAT],
    run: async (s, p) => formatDigest(await sha(p.algorithm, utf8.encode(requireText(s))), p.format),
    examples: [{ input: 'abc', output: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' }, { input: 'abc', params: { algorithm: 'SHA-1' }, output: 'a9993e364706816aba3e25717850c26c9cd0d89d' },
      { input: '', params: { algorithm: 'SHA-256', format: 'base64' }, output: '47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=' }] }),
  t({ id: 'encode.file-hash', slug: 'file-hash', title: 'File checksum (SHA, MD5, CRC32)', summary: 'Compute SHA-256, SHA-1, SHA-384, SHA-512, MD5 and CRC32 checksums of a file, all at once or one at a time.', tags: ['hash', 'checksum', 'file', 'security', 'download'], ...FILE_IN,
    params: [{ id: 'algorithm', label: 'Algorithm', kind: 'enum', default: 'all', options: [{ value: 'all', label: 'All' }, ...SHA_OPTIONS, { value: 'MD5', label: 'MD5 (not for security)' }, { value: 'CRC32', label: 'CRC32 (not for security)' }] }],
    run: async (f, p, ctx) => {
      if (p.algorithm !== 'all') return digestHex(p.algorithm, f.bytes);
      const out = [`File: ${f.name || 'Unknown'} (${f.bytes.length} bytes)`];
      for (const alg of ['SHA-256', 'SHA-1', 'SHA-384', 'SHA-512', 'MD5', 'CRC32']) { ctx?.check?.(); out.push(`${alg}: ${await digestHex(alg, f.bytes)}`); }
      out.push('MD5, SHA-1 and CRC32 detect accidental corruption only; use SHA-256 or stronger against tampering.');
      return out.join('\n');
    },
    examples: [{ input: fileOf('abc.txt', 'text/plain', 'abc'), check: (o) => o.includes('SHA-256: ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad') && o.includes('MD5: 900150983cd24fb0d6963f7d28e17f72') && o.includes('CRC32: 352441c2') && o.includes('(3 bytes)') },
      { input: fileOf('n.txt', 'text/plain', '123456789'), params: { algorithm: 'CRC32' }, output: 'cbf43926' }] }),
  t({ id: 'encode.md5', slug: 'md5-hash', title: 'MD5 hash (legacy, not secure)', summary: 'Compute the MD5 digest of text for legacy checksums and cache keys. MD5 is broken: never use it for passwords or security.', tags: ['hash', 'md5', 'checksum', 'legacy'],
    run: (s) => md5(utf8.encode(requireText(s))),
    examples: [{ input: '', output: 'd41d8cd98f00b204e9800998ecf8427e' }, { input: 'abc', output: '900150983cd24fb0d6963f7d28e17f72' }, { input: 'The quick brown fox jumps over the lazy dog', output: '9e107d9d372bb6826bd81d3542a419d6' }] }),
  t({ id: 'encode.crc32', slug: 'crc32-checksum', title: 'CRC32 checksum', summary: 'Compute the CRC-32 checksum (the one used by ZIP, PNG and Ethernet) of text, as hex or a decimal number.', tags: ['checksum', 'crc32', 'developer'],
    params: [{ id: 'format', label: 'Output', kind: 'enum', default: 'hex', options: [{ value: 'hex', label: 'Hex' }, { value: 'decimal', label: 'Unsigned decimal' }] }],
    run: (s, p) => { const c = crc32(utf8.encode(requireText(s))); return p.format === 'decimal' ? String(c) : c.toString(16).padStart(8, '0'); },
    examples: [{ input: '123456789', output: 'cbf43926' }, { input: '123456789', params: { format: 'decimal' }, output: '3421780262' }, { input: '', output: '00000000' }] }),
  t({ id: 'encode.hmac', slug: 'hmac-generator', title: 'HMAC generator', summary: 'Sign text with a secret key using HMAC-SHA-256 (or SHA-1/384/512) to create or check webhook and API signatures.', tags: ['hmac', 'signature', 'webhook', 'security', 'developer'],
    params: [{ id: 'key', label: 'Secret key', kind: 'string', default: '', required: true, maxLength: 4096 }, { id: 'keyFormat', label: 'Key format', kind: 'enum', default: 'text', options: [{ value: 'text', label: 'Text (UTF-8)' }, { value: 'hex', label: 'Hex' }] },
      { id: 'algorithm', label: 'Hash', kind: 'enum', default: 'SHA-256', options: SHA_OPTIONS }, OUT_FORMAT],
    run: async (s, p) => {
      let key;
      if (p.keyFormat === 'hex') { const h = p.key.replace(/\s+/g, ''); if (!/^(?:[0-9a-fA-F]{2})+$/.test(h)) fail('PARAM', 'The hex key must contain pairs of 0-9/a-f digits.'); key = Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16)); } else key = utf8.encode(p.key);
      const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: p.algorithm }, false, ['sign']);
      return formatDigest(new Uint8Array(await subtle().sign('HMAC', k, utf8.encode(requireText(s)))), p.format);
    },
    examples: [{ input: 'what do ya want for nothing?', params: { key: 'Jefe' }, output: '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843' },
      { input: 'Hi There', params: { key: '0b'.repeat(20), keyFormat: 'hex' }, output: 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7' }, { input: 'x', params: { key: '' }, error: 'PARAM' }] }),
  t({ id: 'encode.checksum-verify', slug: 'checksum-verifier', title: 'Verify a file checksum', summary: 'Check a downloaded file against a published checksum; the algorithm (SHA-256, SHA-1, SHA-512, MD5, CRC32…) is detected from its length.', tags: ['checksum', 'hash', 'download', 'security'], ...FILE_IN,
    params: [{ id: 'expected', label: 'Expected checksum (hex)', kind: 'string', default: '', required: true, maxLength: 1000, help: 'Paste the hex digest; lines like “<hash>  file.iso” or “SHA256 (file) = <hash>” also work.' }],
    run: async (f, p) => {
      const candidates = (p.expected.match(/[0-9a-fA-F]+/g) || []).filter((h) => BY_HEX_LENGTH.has(h.length)).sort((a, b) => b.length - a.length);
      if (!candidates.length) fail('PARAM', 'Paste a hex checksum of 8, 32, 40, 64, 96 or 128 characters.');
      const expected = candidates[0].toLowerCase();
      const alg = BY_HEX_LENGTH.get(expected.length);
      const actual = await digestHex(alg, f.bytes);
      return [`Result: ${actual === expected ? 'MATCH' : 'MISMATCH'}`, `Algorithm: ${alg} (detected from ${expected.length} hex characters)`, `Expected: ${expected}`, `Actual:   ${actual}`,
        actual === expected ? (alg === 'MD5' || alg === 'CRC32' || alg === 'SHA-1' ? `The file matches. ${alg} only rules out accidental corruption, not deliberate tampering.` : 'The file matches the published checksum.') : 'The file differs from the expected checksum. Re-download it or check that you copied the right checksum.'].join('\n');
    },
    examples: [{ input: fileOf('abc.txt', 'text/plain', 'abc'), params: { expected: 'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD  abc.txt' }, check: (o) => o.startsWith('Result: MATCH') && o.includes('SHA-256') },
      { input: fileOf('abc.txt', 'text/plain', 'abd'), params: { expected: 'MD5 (abc.txt) = 900150983cd24fb0d6963f7d28e17f72' }, check: (o) => o.startsWith('Result: MISMATCH') && o.includes('MD5') },
      { input: fileOf('abc.txt', 'text/plain', 'abc'), params: { expected: 'xyz' }, error: 'PARAM' }] }),
  t({ id: 'encode.jwt-decode', slug: 'jwt-decoder', title: 'JWT decoder', summary: 'Decode a JSON Web Token’s header and payload and show iat/nbf/exp as dates. The signature is NOT verified.', tags: ['jwt', 'auth', 'json', 'developer', 'security'],
    run: (s) => decodeJwt(s),
    examples: [{ input: JWT_SAMPLE, check: (o) => o.startsWith('Signature: NOT verified') && o.includes('"name": "John Doe"') && o.includes('Issued at (iat): 1516239022 → 2018-01-18T01:30:22.000Z') && o.includes('Algorithm (header "alg"): HS256') },
      { input: 'not.a.jwt', error: 'INPUT' }, { input: 'abc', error: 'INPUT' }] }),
];
