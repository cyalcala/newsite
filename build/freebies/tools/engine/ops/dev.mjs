// Developer utilities. Pure unless declared (random and clock tools say so in their contract).
import { defineTool, fail, requireText, lines } from '../core.mjs';

const t = (spec) => defineTool({ category: 'developer', version: 1, permissions: [], deterministic: true, input: 'text', output: 'text', ...spec });

// ---- randomness (unbiased rejection sampling)
function randomIndex(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) { crypto.getRandomValues(buf); if (buf[0] < limit) return buf[0] % n; }
}
function uuid4() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const SETS = { lower: 'abcdefghijkmnopqrstuvwxyz', upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits: '23456789', symbols: '!@#$%^&*()-_=+[]{};:,.?' };
const FULL = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: SETS.symbols };

/** Character-pool entropy estimate in bits (an upper bound for random strings). */
export function entropyBits(pw) {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
  return pool ? [...pw].length * Math.log2(pool) : 0;
}

// ---- colours
export function parseColor(input) {
  const s = String(input).trim().toLowerCase();
  let m;
  if ((m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s))) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  if ((m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+[\d.]+%?)?\s*\)$/.exec(s))) {
    const [r, g, b] = m.slice(1, 4).map(Number);
    if ([r, g, b].every((v) => v <= 255)) return { r, g, b };
  }
  if ((m = /^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:[\s,/]+[\d.]+%?)?\s*\)$/.exec(s))) {
    const hh = ((Number(m[1]) % 360) + 360) % 360, ss = Math.min(100, Number(m[2])) / 100, ll = Math.min(100, Number(m[3])) / 100;
    const k = (n) => (n + hh / 30) % 12, a = ss * Math.min(ll, 1 - ll);
    const f = (n) => Math.round(255 * (ll - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return { r: f(0), g: f(8), b: f(4) };
  }
  fail('INPUT', 'Enter a colour like #0b4f8a, rgb(11 79 138) or hsl(208 85% 29%).');
}
function toHsl({ r, g, b }) {
  const R = r / 255, G = g / 255, B = b / 255, max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4; h = (h * 60 + 360) % 360; }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}
/** WCAG 2.x relative luminance and contrast ratio. */
export function luminance({ r, g, b }) {
  const c = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}
export function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

// ---- semver
const SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
export function compareSemver(a, b) {
  const pa = SEMVER.exec(a), pb = SEMVER.exec(b);
  if (!pa || !pb) fail('INPUT', `“${String(!pa ? a : b).slice(0, 40)}” is not a SemVer 2.0.0 version.`);
  for (let i = 1; i <= 3; i++) { const d = BigInt(pa[i]) - BigInt(pb[i]); if (d) return d > 0n ? 1 : -1; }
  if (!pa[4] && !pb[4]) return 0;
  if (!pa[4]) return 1;
  if (!pb[4]) return -1;
  const xa = pa[4].split('.'), xb = pb[4].split('.');
  for (let i = 0; i < Math.max(xa.length, xb.length); i++) {
    if (xa[i] === undefined) return -1;
    if (xb[i] === undefined) return 1;
    const na = /^\d+$/.test(xa[i]), nb = /^\d+$/.test(xb[i]);
    if (na && nb) { const d = BigInt(xa[i]) - BigInt(xb[i]); if (d) return d > 0n ? 1 : -1; } else if (na !== nb) return na ? -1 : 1; else if (xa[i] !== xb[i]) return xa[i] < xb[i] ? -1 : 1;
  }
  return 0;
}

// ---- cron
const CRON_FIELDS = [['minute', 0, 59], ['hour', 0, 23], ['day of month', 1, 31], ['month', 1, 12], ['day of week', 0, 7]];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function explainCron(expr) {
  const macros = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
  const src = macros[expr.trim().toLowerCase()] || expr.trim();
  const parts = src.split(/\s+/);
  if (parts.length !== 5) fail('INPUT', 'Standard cron has 5 fields: minute hour day-of-month month day-of-week.');
  const describe = parts.map((p, i) => {
    const [name, lo, hi] = CRON_FIELDS[i];
    const names = i === 3 ? MONTHS : i === 4 ? DAYS : null;
    const num = (x) => { const k = names ? names.indexOf(x.toLowerCase()) : -1; const v = k >= 0 ? k + (i === 3 ? 1 : 0) : /^\d+$/.test(x) ? Number(x) : NaN; if (!(v >= lo && v <= hi)) fail('INPUT', `“${x.slice(0, 10)}” is not valid for ${name} (${lo}–${hi}).`); return v; };
    const label = (v) => (i === 3 ? MONTH_NAMES[v - 1] : i === 4 ? DAY_NAMES[v] : String(v));
    return p.split(',').map((item) => {
      const [range, stepS] = item.split('/');
      if (stepS !== undefined && !/^[1-9]\d*$/.test(stepS)) fail('INPUT', `Invalid step in ${name}.`);
      const step = stepS ? ` every ${stepS} ${name}${Number(stepS) > 1 ? 's' : ''}` : '';
      if (range === '*') return step ? step.trim() : `every ${name}`;
      if (range.includes('-')) { const [a, b] = range.split('-').map(num); if (a > b) fail('INPUT', `Range ${range} in ${name} runs backwards.`); return `${name} ${label(a)} through ${label(b)}${step}`; }
      return `${name} ${label(num(range))}${step}`;
    }).join(', ');
  });
  return { normalized: src, describe };
}

// ---- tables
const HTTP = { 100: 'Continue', 101: 'Switching Protocols', 200: 'OK', 201: 'Created', 202: 'Accepted', 203: 'Non-Authoritative Information', 204: 'No Content', 205: 'Reset Content', 206: 'Partial Content', 300: 'Multiple Choices', 301: 'Moved Permanently', 302: 'Found', 303: 'See Other', 304: 'Not Modified', 305: 'Use Proxy', 307: 'Temporary Redirect', 308: 'Permanent Redirect', 400: 'Bad Request', 401: 'Unauthorized', 402: 'Payment Required', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 406: 'Not Acceptable', 407: 'Proxy Authentication Required', 408: 'Request Timeout', 409: 'Conflict', 410: 'Gone', 411: 'Length Required', 412: 'Precondition Failed', 413: 'Content Too Large', 414: 'URI Too Long', 415: 'Unsupported Media Type', 416: 'Range Not Satisfiable', 417: 'Expectation Failed', 421: 'Misdirected Request', 422: 'Unprocessable Content', 426: 'Upgrade Required', 500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout', 505: 'HTTP Version Not Supported' };
const MIME = { txt: 'text/plain', html: 'text/html', htm: 'text/html', css: 'text/css', csv: 'text/csv', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', xml: 'application/xml', pdf: 'application/pdf', zip: 'application/zip', gz: 'application/gzip', tar: 'application/x-tar', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/vnd.microsoft.icon', bmp: 'image/bmp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', srt: 'application/x-subrip', vtt: 'text/vtt', md: 'text/markdown', yaml: 'application/yaml', yml: 'application/yaml', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', odt: 'application/vnd.oasis.opendocument.text', epub: 'application/epub+zip', wasm: 'application/wasm' };
const UNSAFE_KEY = (k) => k === '__proto__' || k === 'constructor' || k === 'prototype';

const SEMVER_RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
export const tools = [
  t({ id: 'dev.uuid', slug: 'uuid-generator', title: 'UUID generator', summary: 'Generate random version 4 UUIDs with the browser’s secure random number generator.', tags: ['id', 'random', 'guid'], input: 'none',
    permissions: ['crypto-random'], deterministic: false, params: [{ id: 'count', label: 'How many', kind: 'int', default: 5, min: 1, max: 1000 }, { id: 'upper', label: 'Upper case', kind: 'bool', default: false }],
    run: (_, p) => Array.from({ length: p.count }, () => (p.upper ? uuid4().toUpperCase() : uuid4())).join('\n'),
    examples: [{ input: undefined, params: { count: 3 }, check: (o) => o.split('\n').length === 3 && o.split('\n').every((u) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u)) }] }),
  t({ id: 'dev.password', slug: 'password-generator', title: 'Password generator', summary: 'Create strong random passwords with unbiased secure randomness; look-alike characters can be excluded.', tags: ['security', 'privacy', 'random'], input: 'none',
    permissions: ['crypto-random'], deterministic: false,
    params: [{ id: 'length', label: 'Length', kind: 'int', default: 20, min: 6, max: 256 }, { id: 'count', label: 'How many', kind: 'int', default: 3, min: 1, max: 100 }, { id: 'upper', label: 'Upper case', kind: 'bool', default: true }, { id: 'digits', label: 'Digits', kind: 'bool', default: true }, { id: 'symbols', label: 'Symbols', kind: 'bool', default: true }, { id: 'unambiguous', label: 'Avoid look-alikes (l, 1, O, 0)', kind: 'bool', default: true }],
    run: (_, p) => {
      const S = p.unambiguous ? SETS : FULL;
      const groups = [S.lower, p.upper && S.upper, p.digits && S.digits, p.symbols && S.symbols].filter(Boolean);
      const all = groups.join('');
      const one = () => {
        for (;;) { const pw = Array.from({ length: p.length }, () => all[randomIndex(all.length)]).join(''); if (p.length < groups.length || groups.every((g) => [...pw].some((c) => g.includes(c)))) return pw; }
      };
      const bits = (p.length * Math.log2(all.length)).toFixed(0);
      return Array.from({ length: p.count }, one).join('\n') + `\n\nEach password: about ${bits} bits of entropy (${all.length}-character set).`;
    },
    examples: [{ input: undefined, params: { length: 12, count: 2, symbols: false }, check: (o) => o.split('\n').slice(0, 2).every((x) => /^[A-Za-z0-9]{12}$/.test(x) && /\d/.test(x) && /[A-Z]/.test(x)) }] }),
  t({ id: 'dev.token', slug: 'random-token', title: 'Random token generator', summary: 'Generate secure random tokens as hex or URL-safe Base64, for API keys, secrets and nonces.', tags: ['security', 'random', 'api'], input: 'none',
    permissions: ['crypto-random'], deterministic: false,
    params: [{ id: 'bytes', label: 'Random bytes', kind: 'int', default: 32, min: 8, max: 1024 }, { id: 'format', label: 'Format', kind: 'enum', default: 'hex', options: [{ value: 'hex', label: 'Hex' }, { value: 'base64url', label: 'Base64 URL-safe' }] }],
    run: (_, p) => { const b = crypto.getRandomValues(new Uint8Array(p.bytes)); return p.format === 'hex' ? [...b].map((x) => x.toString(16).padStart(2, '0')).join('') : btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    examples: [{ input: undefined, params: { bytes: 16 }, check: (o) => /^[0-9a-f]{32}$/.test(o) }] }),
  t({ id: 'dev.password-strength', slug: 'password-strength', title: 'Password strength estimate', summary: 'Estimate a password’s entropy from its length and character variety and flag common weaknesses. Nothing is sent anywhere.', tags: ['security', 'privacy'],
    run: (s) => {
      const pw = requireText(s, 1000).replace(/\r?\n$/, '');
      if (!pw) fail('INPUT', 'Type a password to check.');
      const bits = entropyBits(pw);
      const notes = [];
      if ([...pw].length < 12) notes.push('Shorter than 12 characters.');
      if (/(.)\1{2,}/.test(pw)) notes.push('Contains a character repeated three or more times.');
      if (/(?:0123|1234|2345|3456|4567|5678|6789|abcd|bcde|qwer|asdf|zxcv)/i.test(pw)) notes.push('Contains a keyboard or number sequence.');
      if (/^(?:password|letmein|welcome|admin|qwerty|iloveyou|monkey|dragon)/i.test(pw)) notes.push('Starts with a very common password.');
      const band = bits < 40 ? 'Weak' : bits < 60 ? 'Fair' : bits < 80 ? 'Strong' : 'Very strong';
      return [`Estimate: ${band} (about ${bits.toFixed(0)} bits if every character were chosen at random)`, ...notes.map((n) => '• ' + n), 'This is a character-pool estimate. Real strength is lower for words, names and patterns; a password manager’s random passwords are best.'].join('\n');
    },
    examples: [{ input: 'abcd123', check: (o) => o.startsWith('Estimate: Weak') && o.includes('sequence') }, { input: 'Xk9#mQ2$vL7!pR4&', check: (o) => o.includes('Very strong') }] }),
  t({ id: 'dev.timestamp', slug: 'timestamp-converter', title: 'Unix timestamp converter', summary: 'Convert Unix timestamps (seconds or milliseconds, detected automatically) to ISO dates, or ISO dates back to timestamps.', tags: ['time', 'date', 'epoch'],
    params: [{ id: 'zone', label: 'Also show in time zone', kind: 'string', default: 'UTC', maxLength: 60 }],
    run: (s, p) => lines(requireText(s)).filter((l) => l.trim()).slice(0, 1000).map((l) => {
      const x = l.trim();
      let ms;
      if (/^-?\d+(\.\d+)?$/.test(x)) { const n = Number(x); ms = Math.abs(n) >= 1e11 ? n : n * 1000; } else { ms = Date.parse(x); }
      if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return `${x.slice(0, 60)} → not a recognised date or timestamp`;
      const d = new Date(ms);
      let local = '';
      try { local = new Intl.DateTimeFormat('en-CA', { timeZone: p.zone, dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' }).format(d) + ' ' + p.zone; } catch { fail('PARAM', 'Use an IANA time zone such as UTC, Asia/Manila or America/New_York.'); }
      return `${x} → ${d.toISOString()} · seconds ${Math.floor(ms / 1000)} · ms ${Math.round(ms)} · ${local}`;
    }).join('\n'),
    examples: [{ input: '0\n1700000000\n2024-02-29T12:00:00Z', output: '0 → 1970-01-01T00:00:00.000Z · seconds 0 · ms 0 · 1970-01-01, 00:00:00 UTC\n1700000000 → 2023-11-14T22:13:20.000Z · seconds 1700000000 · ms 1700000000000 · 2023-11-14, 22:13:20 UTC\n2024-02-29T12:00:00Z → 2024-02-29T12:00:00.000Z · seconds 1709208000 · ms 1709208000000 · 2024-02-29, 12:00:00 UTC' }] }),
  t({ id: 'dev.now', slug: 'current-timestamp', title: 'Current timestamp', summary: 'Show the current time from your device clock as Unix seconds, milliseconds, ISO 8601 and RFC 2822 formats.', tags: ['time', 'epoch'], input: 'none',
    permissions: ['clock'], deterministic: false,
    run: () => { const d = new Date(); return [`Unix seconds: ${Math.floor(d.getTime() / 1000)}`, `Unix milliseconds: ${d.getTime()}`, `ISO 8601 (UTC): ${d.toISOString()}`, `RFC 2822: ${d.toUTCString()}`, `Your device time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`].join('\n'); },
    examples: [{ input: undefined, check: (o) => /Unix seconds: \d{10}/.test(o) }] }),
  t({ id: 'dev.base-convert', slug: 'number-base-converter', title: 'Number base converter', summary: 'Convert whole numbers of any size between binary, octal, decimal, hexadecimal and base 36.', tags: ['binary', 'hex', 'math', 'education'],
    params: [{ id: 'from', label: 'Input base', kind: 'enum', default: '10', options: ['2', '8', '10', '16', '36'].map((v) => ({ value: v, label: 'Base ' + v })) }],
    run: (s, p) => lines(requireText(s)).filter((l) => l.trim()).slice(0, 1000).map((l) => {
      const base = BigInt(p.from);
      let x = l.trim().toLowerCase().replace(/[_\s]/g, '').replace(/^(0x|0b|0o)/, '');
      const neg = x.startsWith('-'); if (neg) x = x.slice(1);
      const digits = '0123456789abcdefghijklmnopqrstuvwxyz'.slice(0, Number(base));
      if (!x || x.length > 4000 || [...x].some((c) => !digits.includes(c))) fail('INPUT', `“${l.trim().slice(0, 30)}” is not a base ${p.from} number.`);
      let n = 0n; for (const c of x) n = n * base + BigInt(digits.indexOf(c));
      const f = (b) => (neg ? '-' : '') + n.toString(b);
      return `${l.trim()} → bin ${f(2)} · oct ${f(8)} · dec ${f(10)} · hex ${f(16)} · b36 ${f(36)}`;
    }).join('\n'),
    examples: [{ input: '255\n-10', output: '255 → bin 11111111 · oct 377 · dec 255 · hex ff · b36 73\n-10 → bin -1010 · oct -12 · dec -10 · hex -a · b36 -a' }, { input: 'ff', params: { from: '10' }, error: 'INPUT' }] }),
  t({ id: 'dev.color', slug: 'color-converter', title: 'Colour converter', summary: 'Convert colours between HEX, RGB and HSL, one colour per line, with each colour’s WCAG relative luminance.', tags: ['css', 'design', 'color'],
    run: (s) => lines(requireText(s)).filter((l) => l.trim()).slice(0, 500).map((l) => { const c = parseColor(l); const h = toHsl(c); return `${hex(c)} · rgb(${c.r} ${c.g} ${c.b}) · hsl(${h.h} ${h.s}% ${h.l}%) · luminance ${luminance(c).toFixed(4)}`; }).join('\n'),
    examples: [{ input: '#0b4f8a\nrgb(255, 255, 255)', output: '#0b4f8a · rgb(11 79 138) · hsl(208 85% 29%) · luminance 0.0750\n#ffffff · rgb(255 255 255) · hsl(0 0% 100%) · luminance 1.0000' }, { input: 'blurple', error: 'INPUT' }] }),
  t({ id: 'dev.contrast', slug: 'contrast-checker', title: 'WCAG contrast checker', summary: 'Check the contrast ratio of a text and background colour against WCAG 2 AA and AAA thresholds.', tags: ['accessibility', 'a11y', 'design', 'color'], category: 'developer',
    params: [{ id: 'background', label: 'Background colour', kind: 'string', default: '#ffffff', maxLength: 60, required: true }],
    run: (s, p) => { const fg = parseColor(requireText(s, 100)); const bg = parseColor(p.background); const r = contrast(fg, bg); const pf = (n) => (r >= n ? 'pass' : 'fail');
      return [`Contrast ratio: ${(Math.floor(r * 100) / 100).toFixed(2)}:1 (${hex(fg)} on ${hex(bg)})`, `AA normal text (4.5:1): ${pf(4.5)}`, `AA large text (3:1): ${pf(3)}`, `AAA normal text (7:1): ${pf(7)}`, `AAA large text (4.5:1): ${pf(4.5)}`, `Non-text UI components (3:1): ${pf(3)}`].join('\n'); },
    examples: [{ input: '#000', params: { background: '#fff' }, check: (o) => o.startsWith('Contrast ratio: 21.00:1') }, { input: '#767676', params: { background: '#ffffff' }, check: (o) => o.includes('4.54:1') && o.includes('AA normal text (4.5:1): pass') }] }),
  t({ id: 'dev.url-parse', slug: 'url-parser', title: 'URL parser', summary: 'Break a URL into protocol, host, port, path, query parameters and fragment, with every value decoded.', tags: ['url', 'web', 'marketing', 'utm'],
    run: (s) => { let u; try { u = new URL(requireText(s, 20000).trim()); } catch { fail('INPUT', 'Enter a full URL including https://'); }
      const q = [...u.searchParams].map(([k, v]) => `  ${k} = ${v}`);
      return [`Protocol: ${u.protocol}`, `Host: ${u.hostname}`, `Port: ${u.port || '(default)'}`, `Path: ${decodeURIComponent(u.pathname)}`, `Query parameters: ${q.length || 'none'}`, ...q, `Fragment: ${u.hash ? decodeURIComponent(u.hash.slice(1)) : '(none)'}`, u.username ? 'Warning: the URL contains a username/password.' : ''].filter(Boolean).join('\n'); },
    examples: [{ input: 'https://example.com:8080/a%20b?utm_source=news&x=1#top', output: 'Protocol: https:\nHost: example.com\nPort: 8080\nPath: /a b\nQuery parameters: 2\n  utm_source = news\n  x = 1\nFragment: top' }, { input: 'not a url', error: 'INPUT' }] }),
  t({ id: 'dev.query-to-json', slug: 'query-string-to-json', title: 'Query string to JSON', summary: 'Turn a URL query string into JSON; repeated keys become arrays.', tags: ['url', 'json', 'api'],
    run: (s) => { const x = requireText(s, 100000).trim(); const qs = x.includes('?') ? x.slice(x.indexOf('?') + 1).split('#')[0] : x; const out = Object.create(null);
      for (const [k, v] of new URLSearchParams(qs)) { if (UNSAFE_KEY(k)) continue; out[k] = k in out ? [].concat(out[k], v) : v; } return JSON.stringify(out, null, 2); },
    examples: [{ input: '?a=1&b=two%20words&a=3&__proto__=x', output: '{\n  "a": [\n    "1",\n    "3"\n  ],\n  "b": "two words"\n}' }] }),
  t({ id: 'dev.json-to-query', slug: 'json-to-query-string', title: 'JSON to query string', summary: 'Encode a flat JSON object as a URL query string; arrays become repeated keys.', tags: ['url', 'json', 'api'],
    run: (s) => { let o; try { o = JSON.parse(requireText(s, 1000000)); } catch { fail('INPUT', 'Enter a JSON object such as {"a": 1}.'); }
      if (!o || typeof o !== 'object' || Array.isArray(o)) fail('INPUT', 'Enter a JSON object such as {"a": 1}.');
      const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) { if (x !== null && typeof x === 'object') fail('INPUT', `Value for “${k.slice(0, 30)}” is nested; flatten it first.`); p.append(k, String(x)); } return p.toString(); },
    examples: [{ input: '{"q":"free tools","page":2,"tag":["a","b"]}', output: 'q=free+tools&page=2&tag=a&tag=b' }, { input: '[1]', error: 'INPUT' }] }),
  t({ id: 'dev.cron', slug: 'cron-explainer', title: 'Cron expression explainer', summary: 'Validate a standard five-field cron expression and explain each field in plain English.', tags: ['schedule', 'automation', 'devops'],
    run: (s) => { const { normalized, describe } = explainCron(requireText(s, 500)); return [`Expression: ${normalized}`, ...['Minute', 'Hour', 'Day of month', 'Month', 'Day of week'].map((n, i) => `${n}: ${describe[i]}`), 'When both day of month and day of week are restricted, standard cron runs when either matches.'].join('\n'); },
    examples: [{ input: '*/15 9-17 * * mon-fri', check: (o) => o.includes('Minute: every 15 minutes') && o.includes('Hour: hour 9 through 17') && o.includes('Monday through Friday') }, { input: '61 * * * *', error: 'INPUT' }] }),
  t({ id: 'dev.semver', slug: 'semver-sort', title: 'SemVer sorter', summary: 'Sort version numbers by Semantic Versioning 2.0.0 precedence, including pre-release tags.', tags: ['version', 'npm', 'release'],
    params: [{ id: 'order', label: 'Order', kind: 'enum', default: 'asc', options: [{ value: 'asc', label: 'Oldest first' }, { value: 'desc', label: 'Newest first' }] }],
    run: (s, p) => { const v = lines(requireText(s)).map((x) => x.trim()).filter(Boolean).slice(0, 5000); for (const x of v) if (!SEMVER_RE.test(x)) fail('INPUT', `“${x.slice(0, 40)}” is not a SemVer version such as 1.2.3.`); v.sort(compareSemver); if (p.order === 'desc') v.reverse(); return v.join('\n'); },
    examples: [{ input: '1.0.0\n1.0.0-alpha\n1.0.0-alpha.1\n1.0.0-beta.11\n1.0.0-beta.2\n1.0.0-rc.1\n0.9.12', output: '0.9.12\n1.0.0-alpha\n1.0.0-alpha.1\n1.0.0-beta.2\n1.0.0-beta.11\n1.0.0-rc.1\n1.0.0' }, { input: '1.0', error: 'INPUT' }] }),
  t({ id: 'dev.chmod', slug: 'chmod-calculator', title: 'chmod calculator', summary: 'Convert Unix file permissions between octal (755) and symbolic (rwxr-xr-x) notation, with a plain explanation.', tags: ['linux', 'permissions', 'server'],
    run: (s) => { const x = requireText(s, 50).trim(); let bits;
      if (/^[0-7]{3,4}$/.test(x)) bits = x.slice(-3).split('').map(Number);
      else if (/^[r-][w-][x-][r-][w-][x-][r-][w-][x-]$/.test(x)) bits = [0, 1, 2].map((i) => (x[i * 3] === 'r' ? 4 : 0) + (x[i * 3 + 1] === 'w' ? 2 : 0) + (x[i * 3 + 2] === 'x' ? 1 : 0));
      else fail('INPUT', 'Enter octal like 755 or symbolic like rwxr-xr-x.');
      const sym = bits.map((b) => (b & 4 ? 'r' : '-') + (b & 2 ? 'w' : '-') + (b & 1 ? 'x' : '-')).join('');
      const words = (b) => [b & 4 && 'read', b & 2 && 'write', b & 1 && 'execute'].filter(Boolean).join(', ') || 'nothing';
      return [`Octal: ${bits.join('')}`, `Symbolic: ${sym}`, `Owner: ${words(bits[0])}`, `Group: ${words(bits[1])}`, `Others: ${words(bits[2])}`].join('\n'); },
    examples: [{ input: '754', output: 'Octal: 754\nSymbolic: rwxr-xr--\nOwner: read, write, execute\nGroup: read, execute\nOthers: read' }, { input: 'rw-r--r--', check: (o) => o.startsWith('Octal: 644') }] }),
  t({ id: 'dev.bytes', slug: 'byte-size-converter', title: 'Byte size converter', summary: 'Convert sizes like “1.5 GB” or “800 MiB” between bytes and both decimal (kB, MB) and binary (KiB, MiB) units.', tags: ['storage', 'units', 'files'],
    run: (s) => lines(requireText(s)).filter((l) => l.trim()).slice(0, 500).map((l) => {
      const m = /^\s*([\d.,]+)\s*([kmgtp]?i?b|bytes?)?\s*$/i.exec(l);
      if (!m) fail('INPUT', `“${l.trim().slice(0, 30)}” is not a size like 1.5 GB.`);
      const n = Number(m[1].replace(/,/g, '')); const u = (m[2] || 'b').toLowerCase().replace(/ytes?$/, '');
      const pow = 'bkmgtp'.indexOf(u[0]); const binary = u.includes('i');
      const bytes = n * (binary ? 1024 : 1000) ** Math.max(0, pow);
      const fmt = (b, base, units) => { let i = 0, v = b; while (v >= base && i < units.length - 1) { v /= base; i++; } return `${+v.toFixed(3)} ${units[i]}`; };
      return `${l.trim()} = ${Math.round(bytes).toLocaleString('en-US')} bytes = ${fmt(bytes, 1000, ['B', 'kB', 'MB', 'GB', 'TB', 'PB'])} = ${fmt(bytes, 1024, ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'])}`;
    }).join('\n'),
    examples: [{ input: '1.5 GB\n1 MiB', output: '1.5 GB = 1,500,000,000 bytes = 1.5 GB = 1.397 GiB\n1 MiB = 1,048,576 bytes = 1.049 MB = 1 MiB' }] }),
  t({ id: 'dev.http-status', slug: 'http-status-codes', title: 'HTTP status code lookup', summary: 'Look up the standard meaning of HTTP status codes as defined in RFC 9110; leave empty to list them all.', tags: ['web', 'api', 'http'],
    run: (s) => { const codes = requireText(s, 10000).match(/\d{3}/g); const list = codes ? codes : Object.keys(HTTP); return list.map((c) => `${c} ${HTTP[c] || '(not a standard RFC 9110 code)'}`).join('\n'); },
    examples: [{ input: '404 418', output: '404 Not Found\n418 (not a standard RFC 9110 code)' }] }),
  t({ id: 'dev.mime', slug: 'mime-type-lookup', title: 'MIME type lookup', summary: 'Find the MIME type for a file extension or the usual extensions for a MIME type, from a curated common list.', tags: ['web', 'files', 'http'],
    run: (s) => lines(requireText(s)).map((l) => l.trim().toLowerCase()).filter(Boolean).slice(0, 500).map((x) => {
      if (x.includes('/')) { const ex = Object.entries(MIME).filter(([, m]) => m === x).map(([e]) => '.' + e); return `${x} → ${ex.length ? ex.join(', ') : 'not in River’s common list'}`; }
      const e = x.replace(/^.*\./, ''); return `.${e} → ${MIME[e] || 'not in River’s common list'}`;
    }).join('\n'),
    examples: [{ input: 'photo.JPG\nimage/jpeg\n.xyz', output: '.jpg → image/jpeg\nimage/jpeg → .jpg, .jpeg\n.xyz → not in River’s common list' }] }),
  t({ id: 'dev.env-to-json', slug: 'env-to-json', title: '.env to JSON', summary: 'Convert a .env file of KEY=value lines into JSON, handling quotes, comments and export prefixes.', tags: ['config', 'json', 'devops'],
    run: (s) => { const out = Object.create(null);
      for (const [i, raw] of lines(requireText(s)).entries()) { const l = raw.trim(); if (!l || l.startsWith('#')) continue;
        const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(l); if (!m) fail('INPUT', `Line ${i + 1} is not KEY=value.`);
        let v = m[2]; if (/^"(.*)"$/.test(v)) v = v.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"'); else if (/^'(.*)'$/.test(v)) v = v.slice(1, -1); else v = v.replace(/\s+#.*$/, '');
        if (!UNSAFE_KEY(m[1])) out[m[1]] = v; }
      return JSON.stringify(out, null, 2); },
    examples: [{ input: '# c\nexport A=1\nB="two words"\nC=x # note', output: '{\n  "A": "1",\n  "B": "two words",\n  "C": "x"\n}' }, { input: 'not valid', error: 'INPUT' }] }),
  t({ id: 'dev.json-to-env', slug: 'json-to-env', title: 'JSON to .env', summary: 'Convert a flat JSON object into .env KEY=value lines, quoting values that need it.', tags: ['config', 'json', 'devops'],
    run: (s) => { let o; try { o = JSON.parse(requireText(s, 1000000)); } catch { fail('INPUT', 'Enter a JSON object.'); } if (!o || typeof o !== 'object' || Array.isArray(o)) fail('INPUT', 'Enter a JSON object.');
      return Object.entries(o).map(([k, v]) => { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) fail('INPUT', `“${k.slice(0, 30)}” is not a valid variable name.`); if (v !== null && typeof v === 'object') fail('INPUT', `“${k}” is nested.`); const str = String(v ?? ''); return `${k}=${/^[A-Za-z0-9_./:@-]*$/.test(str) ? str : '"' + str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"'}`; }).join('\n'); },
    examples: [{ input: '{"PORT":8080,"NAME":"River Tools"}', output: 'PORT=8080\nNAME="River Tools"' }] }),
  t({ id: 'dev.css-minify', slug: 'css-minifier', title: 'CSS minifier', summary: 'Shrink CSS by removing comments and unnecessary whitespace, keeping strings and rules unchanged.', tags: ['css', 'web', 'performance'],
    run: (s) => { const x = requireText(s); let out = '', i = 0;
      while (i < x.length) { const c = x[i];
        if (c === '/' && x[i + 1] === '*') { const e = x.indexOf('*/', i + 2); i = e < 0 ? x.length : e + 2; continue; }
        if (c === '"' || c === "'") { let j = i + 1; while (j < x.length && x[j] !== c) j += x[j] === '\\' ? 2 : 1; out += x.slice(i, j + 1); i = j + 1; continue; }
        if (/\s/.test(c)) { while (i < x.length && /\s/.test(x[i])) i++; const prev = out.at(-1), next = x[i]; const decl = next === ':' && /^[^{};]*[;}]/.test(x.slice(i)) && out.includes('{'); if (out && next && !decl && !/[{};:,>~+(]/.test(prev) && !/[{};,>~+)!]/.test(next)) out += ' '; continue; }
        out += c; i++; }
      return out.replace(/;}/g, '}'); },
    examples: [{ input: '/* hi */\n.a  >  .b {\n  color : red ;\n  content: " x  y ";\n}\n', output: '.a>.b{color:red;content:" x  y "}' }] }),
  t({ id: 'dev.sql-format', slug: 'sql-formatter', title: 'SQL formatter', summary: 'Tidy SQL by upper-casing keywords and starting major clauses on new lines. Cosmetic only; it does not validate SQL.', tags: ['sql', 'database', 'format'],
    run: (s) => { const KW = /\b(select|from|where|and|or|group by|order by|having|limit|offset|insert into|values|update|set|delete from|join|left join|right join|inner join|outer join|full join|on|as|distinct|union all|union|case|when|then|else|end|in|is|null|not|like|between|create table|alter table|drop table|with|returning|asc|desc)\b/gi;
      const MAJOR = /\s+(FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|VALUES|SET|LEFT JOIN|RIGHT JOIN|INNER JOIN|OUTER JOIN|FULL JOIN|JOIN|UNION ALL|UNION|RETURNING)\b/g;
      return requireText(s).split(/('(?:[^']|'')*')/).map((part, i) => (i % 2 ? part : part.replace(/\s+/g, ' ').replace(KW, (k) => k.toUpperCase()).replace(MAJOR, '\n$1').replace(/\s+(AND|OR)\b/g, '\n  $1'))).join('').trim(); },
    examples: [{ input: "select a, b from t where x = 'from here' and y > 2 order by a", output: "SELECT a, b\nFROM t\nWHERE x = 'from here'\n  AND y > 2\nORDER BY a" }] }),
  t({ id: 'dev.char-codes', slug: 'character-codes', title: 'Character code table', summary: 'List each character with its Unicode code point, decimal value, UTF-8 bytes and name category.', tags: ['unicode', 'ascii', 'education'],
    run: (s) => [...requireText(s, 20000)].slice(0, 5000).map((c) => { const cp = c.codePointAt(0); const utf8 = [...new TextEncoder().encode(c)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
      const cat = /\p{L}/u.test(c) ? 'letter' : /\p{N}/u.test(c) ? 'number' : /\p{Z}|\s/u.test(c) ? 'space' : /\p{P}/u.test(c) ? 'punctuation' : /\p{S}/u.test(c) ? 'symbol' : 'control/other';
      const shown = cp < 32 || cp === 127 ? `(control ${cp})` : c === ' ' ? '(space)' : c;
      return `${shown}\tU+${cp.toString(16).toUpperCase().padStart(4, '0')}\t${cp}\t${utf8}\t${cat}`; }).join('\n'),
    examples: [{ input: 'A é', output: 'A\tU+0041\t65\t41\tletter\n(space)\tU+0020\t32\t20\tspace\né\tU+00E9\t233\tC3 A9\tletter' }] }),
];
