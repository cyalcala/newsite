// Calculators and generators for freelancers, marketers, students and everyday planning.
// Pure and deterministic unless declared (random tools use crypto-random). No clock reads:
// date tools always take the reference date as input. No live data: exchange rates are user-supplied.
//
// Money rounding: amounts are converted to integer minor units (cents; 0 decimals for e.g. JPY)
// and rounded half away from zero at each documented step, then summed as integers.
import { defineTool, fail, lines, requireText } from '../core.mjs';

const t = (spec) => defineTool({ version: 1, permissions: [], deterministic: true, input: 'none', output: 'text', ...spec });
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const graphemes = (s) => [...segmenter.segment(s)].map((x) => x.segment);

// ---------------------------------------------------------------------------------------
// Number and money helpers

const roundHalf = (x) => Math.sign(x) * Math.round(Math.abs(x));
/** Round to 12 significant digits to hide binary floating-point noise, then print. */
export const num = (x) => (Number.isFinite(x) ? String(Number(x.toPrecision(12))) : 'Unknown');
const fixed = (x, d = 2) => Number(x.toFixed(d)).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });

function currencyCode(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) fail('PARAM', 'Currency must be a three-letter ISO 4217 code such as USD, EUR or PHP.', { param: 'currency' });
  return c;
}
/** Money in integer minor units for a currency (cents for USD, yen for JPY). */
export function money(code, locale = 'en-US') {
  const c = currencyCode(code);
  let nf;
  try { nf = new Intl.NumberFormat(locale, { style: 'currency', currency: c }); } catch { fail('PARAM', `Currency code ${c} is not recognised.`, { param: 'currency' }); }
  const d = nf.resolvedOptions().maximumFractionDigits, scale = 10 ** d;
  return {
    code: c, digits: d, scale,
    toMinor: (x) => roundHalf(Number((x * scale).toFixed(6))),
    fmt: (minor) => nf.format(minor / scale),
  };
}
const CURRENCY = { id: 'currency', label: 'Currency (ISO code)', kind: 'string', default: 'USD', maxLength: 3 };

/** Parse a plain decimal number written by a person: `1200`, `-3.5`, `$1,200.50` (commas as thousands). */
function parseAmount(raw, { commas = true } = {}) {
  let s = String(raw).trim().replace(/[\s$€£¥₱₹]/g, '');
  if (commas) s = s.replace(/,(?=\d{3}(?:\D|$))/g, '');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)) return null;
  return Number(s);
}

/** Line items: `description, qty, rate` (or tab / | separated). Commas split from the right. */
export function parseItems(text, m) {
  const items = [];
  lines(requireText(text)).forEach((raw, i) => {
    const l = raw.trim();
    if (!l || l.startsWith('#')) return;
    let parts;
    const sep = l.includes('\t') ? '\t' : l.includes('|') ? '|' : null;
    if (sep) { const p = l.split(sep); parts = p.length < 3 ? null : [p.slice(0, -2).join(sep), p[p.length - 2], p[p.length - 1]]; }
    else { const b = l.lastIndexOf(','); const a = b > 0 ? l.lastIndexOf(',', b - 1) : -1; parts = a < 0 ? null : [l.slice(0, a), l.slice(a + 1, b), l.slice(b + 1)]; }
    if (!parts) fail('INPUT', `Line ${i + 1}: write each item as “description, quantity, rate”.`, { line: i + 1 });
    const qty = parseAmount(parts[1], { commas: !!sep }), rate = parseAmount(parts[2], { commas: !!sep });
    if (qty === null || qty < 0) fail('INPUT', `Line ${i + 1}: quantity must be a number such as 2 or 1.5.`, { line: i + 1 });
    if (rate === null) fail('INPUT', `Line ${i + 1}: rate must be a number such as 50 or 49.99.`, { line: i + 1 });
    if (items.length >= 1000) fail('LIMIT', 'Use at most 1,000 line items.');
    const rateMinor = m.toMinor(rate);
    items.push({ description: parts[0].trim() || 'Item', qty, rateMinor, amount: roundHalf(Number((qty * rateMinor).toFixed(6))) });
  });
  if (!items.length) fail('INPUT', 'Add at least one line item: “description, quantity, rate”.');
  return items;
}

function totals(items, discountPct, taxPct) {
  const subtotal = items.reduce((n, x) => n + x.amount, 0);
  const discount = roundHalf(subtotal * discountPct / 100);
  const tax = roundHalf((subtotal - discount) * taxPct / 100);
  return { subtotal, discount, tax, total: subtotal - discount + tax };
}

function table(rows, align) {
  const w = rows[0].map((_, c) => Math.max(...rows.map((r) => graphemes(String(r[c])).length)));
  return rows.map((r) => r.map((v, c) => { const s = String(v), pad = ' '.repeat(w[c] - graphemes(s).length); return align[c] === 'r' ? pad + s : s + pad; }).join('  ').trimEnd()).join('\n');
}

// ---------------------------------------------------------------------------------------
// Date helpers (proleptic Gregorian, UTC day numbers; never reads the clock)

const DAY = 86400000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function parseDate(s, label = 'Date', param) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
  const bad = () => fail('PARAM', `${label} must be a real date written as YYYY-MM-DD.`, param ? { param } : undefined);
  if (!m) bad();
  const y = +m[1], mo = +m[2], d = +m[3];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) bad();
  return Math.round(ms / DAY);
}
const ymd = (day) => { const d = new Date(day * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
export const isoDate = (day) => new Date(day * DAY).toISOString().slice(0, 10);
const weekday = (day) => ((day + 4) % 7 + 7) % 7; // 1970-01-01 was a Thursday
const dateLabel = (day) => `${isoDate(day)} (${WEEKDAYS[weekday(day)]})`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Mon–Fri days in the half-open range [a, b). */
export function businessDays(a, b) {
  const n = b - a; let count = Math.floor(n / 7) * 5;
  for (let d = a + Math.floor(n / 7) * 7; d < b; d++) { const w = weekday(d); if (w !== 0 && w !== 6) count++; }
  return count;
}
/** Calendar difference a <= b as years, months, days. */
export function calendarDiff(a, b) {
  const x = ymd(a), z = ymd(b);
  let years = z.y - x.y, months = z.m - x.m, days = z.d - x.d;
  if (days < 0) { months--; const pm = z.m === 1 ? 12 : z.m - 1, py = z.m === 1 ? z.y - 1 : z.y; days += daysInMonth(py, pm); }
  if (months < 0) { years--; months += 12; }
  return { years, months, days };
}
function addMonths(day, n) {
  const { y, m, d } = ymd(day);
  const total = y * 12 + (m - 1) + n, ny = Math.floor(total / 12), nm = total % 12 + 1;
  if (ny < 1 || ny > 9999) fail('PARAM', 'The result falls outside the years 0001–9999.');
  return Math.round(Date.UTC(ny, nm - 1, Math.min(d, daysInMonth(ny, nm))) / DAY);
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------------------------------
// Time zones (Intl only, deterministic for a given input)

function zoneFormatter(zone) {
  const z = String(zone || '').trim();
  if (!z || z.length > 64) fail('PARAM', 'Enter an IANA time zone such as Europe/London or Asia/Manila.');
  try {
    return { zone: new Intl.DateTimeFormat('en-US', { timeZone: z }).resolvedOptions().timeZone,
      f: new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }) };
  } catch { return fail('PARAM', `“${z}” is not a time zone this browser recognises. Use an IANA name such as Europe/London.`); }
}
function wallParts(f, ms) { const o = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 }; for (const p of f.formatToParts(ms)) if (p.type in o) o[p.type] = Number(p.value); return o; }
function offsetAt(f, ms) { const o = wallParts(f, ms); return Date.UTC(o.year, o.month - 1, o.day, o.hour % 24, o.minute, o.second) - Math.floor(ms / 1000) * 1000; }
const offsetLabel = (off) => { const m = Math.round(off / 60000), a = Math.abs(m); return `UTC${m < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`; };
/** Resolve a wall-clock time in a zone to an instant; reports DST gaps and repeated hours. */
export function zonedToInstant(wallUtc, f) {
  const offs = [...new Set([offsetAt(f, wallUtc - DAY), offsetAt(f, wallUtc), offsetAt(f, wallUtc + DAY)])];
  const valid = offs.map((o) => wallUtc - o).filter((ms) => offsetAt(f, ms) === wallUtc - ms).sort((a, b) => a - b);
  if (valid.length) return { ms: valid[0], note: valid.length > 1 ? 'This local time happens twice (clocks go back); the earlier one is used.' : '' };
  return { ms: wallUtc - offsetAt(f, wallUtc - DAY), note: 'This local time does not exist (clocks go forward); it is read with the offset in effect before the change.' };
}
function wallLabel(f, ms) { const o = wallParts(f, ms); const p = (n) => String(n).padStart(2, '0'); const day = Math.round(Date.UTC(o.year, o.month - 1, o.day) / DAY); return `${o.year}-${p(o.month)}-${p(o.day)} ${p(o.hour % 24)}:${p(o.minute)} ${WEEKDAYS[weekday(day)].slice(0, 3)}`; }

// ---------------------------------------------------------------------------------------
// Words, numerals and notation

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion'];
function under1000(n) {
  const h = Math.floor(n / 100), r = n % 100, out = [];
  if (h) out.push(ONES[h] + ' hundred');
  if (r) out.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : ''));
  return out.join(' ');
}
/** English words for a whole number string (US style, no “and”), up to 999 trillion. */
export function intToWords(digits) {
  const s = digits.replace(/^0+(?=\d)/, '');
  if (s.length > 15) fail('INPUT', 'Numbers up to 999 trillion are supported.');
  if (s === '0') return 'zero';
  const groups = [];
  for (let i = s.length; i > 0; i -= 3) groups.push(Number(s.slice(Math.max(0, i - 3), i)));
  return groups.map((g, i) => (g ? under1000(g) + (SCALES[i] ? ' ' + SCALES[i] : '') : '')).reverse().filter(Boolean).join(' ');
}

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function toRoman(n) { let x = n, s = ''; for (const [v, r] of ROMAN) while (x >= v) { s += r; x -= v; } return s; }
export function fromRoman(s) {
  const r = s.toUpperCase();
  if (!r || !/^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/.test(r)) return null;
  let n = 0, i = 0;
  for (const [v, sym] of ROMAN) while (r.startsWith(sym, i)) { n += v; i += sym.length; }
  return n;
}

/** Exact decimal parse: value = (neg ? -1 : 1) × digits × 10^exp, digits without leading/trailing zeros. */
export function parseDecimal(raw) {
  const s = String(raw).trim().replace(/,(?=\d{3}(?:\D|$))/g, '').replace(/\s+/g, '');
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:(?:[eE]|[x×*]10\^)([+-]?\d{1,7}))?$/.exec(s);
  if (!m || !(m[2] || m[3])) return null;
  let digits = (m[2] || '') + (m[3] || ''), exp = Number(m[4] || 0) - (m[3] || '').length;
  digits = digits.replace(/^0+/, '');
  if (!digits) return { neg: false, digits: '0', exp: 0 };
  const tz = digits.length - digits.replace(/0+$/, '').length;
  return { neg: m[1] === '-', digits: digits.slice(0, digits.length - tz), exp: exp + tz };
}
function roundDigits(d, sig) {
  if (!sig || d.digits.length <= sig) return d;
  let keep = d.digits.slice(0, sig).split('').map(Number);
  const up = Number(d.digits[sig]) >= 5;
  let exp = d.exp + d.digits.length - sig;
  if (up) { let i = keep.length - 1; while (i >= 0 && keep[i] === 9) { keep[i] = 0; i--; } if (i < 0) { keep.unshift(1); keep.pop(); exp++; } else keep[i]++; }
  let s = keep.join('').replace(/0+$/, ''); exp += keep.length - s.length; if (!s) s = '0';
  return { ...d, digits: s, exp };
}
function plainDecimal(d) {
  if (d.digits === '0') return '0';
  const sign = d.neg ? '-' : '';
  if (d.exp >= 0) return d.exp > 1000 ? null : sign + d.digits + '0'.repeat(d.exp);
  const point = d.digits.length + d.exp;
  if (point > 0) return sign + d.digits.slice(0, point) + '.' + d.digits.slice(point);
  return -point > 1000 ? null : sign + '0.' + '0'.repeat(-point) + d.digits;
}
function mantissa(d, intDigits) { const s = d.digits.padEnd(intDigits, '0'); const r = s.slice(intDigits); return (d.neg ? '-' : '') + s.slice(0, intDigits) + (r ? '.' + r : ''); }

// ---------------------------------------------------------------------------------------
// Units: factors to the SI (or base) unit are exact definitions.

const UNITS = {
  length: { base: 'm', u: { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344, nmi: 1852 } },
  mass: { base: 'kg', u: { mg: 1e-6, g: 0.001, kg: 1, t: 1000, oz: 0.028349523125, lb: 0.45359237, st: 6.35029318 } },
  temperature: { base: 'K', u: { C: null, F: null, K: null } },
  volume: { base: 'L', u: { mL: 0.001, L: 1, m3: 1000, 'tsp-us': 0.00492892159375, 'tbsp-us': 0.01478676478125, 'floz-us': 0.0295735295625, 'cup-us': 0.2365882365, 'pt-us': 0.473176473, 'qt-us': 0.946352946, 'gal-us': 3.785411784, 'floz-uk': 0.0284130625, 'pt-uk': 0.56826125, 'gal-uk': 4.54609 } },
  area: { base: 'm2', u: { cm2: 1e-4, m2: 1, ha: 1e4, km2: 1e6, in2: 0.00064516, ft2: 0.09290304, yd2: 0.83612736, acre: 4046.8564224, mi2: 2589988.110336 } },
  speed: { base: 'm/s', u: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, kn: 1852 / 3600, 'ft/s': 0.3048 } },
  data: { base: 'B', u: { bit: 0.125, B: 1, kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1048576, GiB: 1073741824, TiB: 1099511627776 } },
};
const UNIT_OPTIONS = Object.entries(UNITS).flatMap(([cat, { u }]) => Object.keys(u).map((k) => ({ value: `${cat}:${k}`, label: `${k} (${cat})` })));
const toKelvin = { C: (v) => v + 273.15, F: (v) => (v - 32) * 5 / 9 + 273.15, K: (v) => v };
const fromKelvin = { C: (k) => k - 273.15, F: (k) => (k - 273.15) * 9 / 5 + 32, K: (k) => k };
export function convertUnit(value, from, to) {
  const [ca, a] = from.split(':'), [cb, b] = to.split(':');
  if (ca !== cb) fail('PARAM', `Cannot convert ${ca} to ${cb}. Choose two units of the same kind.`);
  if (ca === 'temperature') { const k = toKelvin[a](value); if (k < -1e-9) fail('PARAM', 'That temperature is below absolute zero.'); return fromKelvin[b](k); }
  return value * UNITS[ca].u[a] / UNITS[ca].u[b];
}

// ---------------------------------------------------------------------------------------
// Statistics

export function parseNumberList(text) {
  const toks = requireText(text).split(/[\s,;]+/).filter(Boolean);
  if (toks.length > 1_000_000) fail('LIMIT', 'Use at most 1,000,000 numbers.');
  return toks.map((tk, i) => { if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(tk)) fail('INPUT', `Item ${i + 1} (“${tk.slice(0, 30)}”) is not a number. Separate numbers with spaces, commas or new lines.`, { item: i + 1 }); const v = Number(tk); if (!Number.isFinite(v)) fail('INPUT', `Item ${i + 1} is too large.`, { item: i + 1 }); return v; });
}
/** Quantile with linear interpolation between closest ranks (Excel QUARTILE.INC, R type 7). */
export const quantile = (sorted, p) => { const h = (sorted.length - 1) * p, lo = Math.floor(h); return lo + 1 < sorted.length ? sorted[lo] + (h - lo) * (sorted[lo + 1] - sorted[lo]) : sorted[lo]; };

// ---------------------------------------------------------------------------------------
// Random (crypto, unbiased by rejection sampling)

function randomBelow(n) {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') fail('UNSUPPORTED', 'Secure random numbers are not available in this browser.');
  const lim = Math.floor(0x100000000 / n) * n, b = new Uint32Array(1);
  do c.getRandomValues(b); while (b[0] >= lim);
  return b[0] % n;
}
function sample(n, k, unique) {
  if (!unique) return Array.from({ length: k }, () => randomBelow(n));
  if (k > n) fail('PARAM', `Cannot pick ${k} unique values from only ${n}.`);
  const picked = new Map(), out = [];
  for (let i = 0; i < k; i++) { const j = i + randomBelow(n - i); const vj = picked.has(j) ? picked.get(j) : j; picked.set(j, picked.has(i) ? picked.get(i) : i); out.push(vj); }
  return out;
}

// ---------------------------------------------------------------------------------------
// Misc helpers

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function httpUrl(s, label, param) {
  let u;
  try { u = new URL(String(s).trim()); } catch { fail('PARAM', `${label} must be a full URL starting with https:// or http://.`, { param }); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') fail('PARAM', `${label} must start with https:// or http://.`, { param });
  return u.href;
}
const pct = (x) => `${num(x)}%`;
const hhmm = (mins) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(Math.round(mins) % 60).padStart(2, '0')}`;
const dur = (mins) => { const m = Math.round(mins); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
function parseClock(s, label, param) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(s).trim());
  if (!m) fail('PARAM', `${label} must be a time such as 09:30.`, { param });
  return Number(m[1]) * 60 + Number(m[2]);
}
const words = (s) => s.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || [];

const ITEMS_EXAMPLE = 'Logo design, 1, 450\nWebsite pages, 5, 120.50\nHosting setup (one-off), 1, 80';

// ---------------------------------------------------------------------------------------
// Tools

const freelance = (spec) => t({ category: 'freelance', ...spec });
const marketing = (spec) => t({ category: 'marketing', ...spec });
const productivity = (spec) => t({ category: 'productivity', ...spec });
const education = (spec) => t({ category: 'education', ...spec });

export const tools = [
  // ---- freelance -------------------------------------------------------------------------
  freelance({ id: 'calc.freelance-rate', slug: 'freelance-hourly-rate-calculator', title: 'Freelance hourly rate calculator', summary: 'Work out the hourly and day rate you need from a target take-home income, billable hours, time off, expenses and tax.', tags: ['rate', 'pricing', 'income'],
    params: [{ id: 'income', label: 'Target take-home income per year', kind: 'number', default: 60000, min: 0, max: 1e10 }, { id: 'expenses', label: 'Business expenses per year', kind: 'number', default: 6000, min: 0, max: 1e10 },
      { id: 'taxPercent', label: 'Tax rate on profit (%)', kind: 'number', default: 25, min: 0, max: 95 }, { id: 'hoursPerWeek', label: 'Billable hours per week', kind: 'number', default: 25, min: 1, max: 100 },
      { id: 'weeksOff', label: 'Weeks off per year (holidays, sick, admin)', kind: 'number', default: 6, min: 0, max: 51 }, { id: 'hoursPerDay', label: 'Billable hours in a day rate', kind: 'number', default: 8, min: 1, max: 24 }, CURRENCY],
    run: (_, p) => { const m = money(p.currency);
      const profit = p.income / (1 - p.taxPercent / 100), revenue = profit + p.expenses, weeks = 52 - p.weeksOff, hours = weeks * p.hoursPerWeek;
      const hourly = revenue / hours;
      return [`Required hourly rate: ${m.fmt(m.toMinor(hourly))}`, `Required day rate (${num(p.hoursPerDay)} h): ${m.fmt(m.toMinor(hourly * p.hoursPerDay))}`, '', 'How it is calculated:',
        `1. Profit before tax = take-home ÷ (1 − tax rate) = ${m.fmt(m.toMinor(p.income))} ÷ ${num(1 - p.taxPercent / 100)} = ${m.fmt(m.toMinor(profit))}`,
        `2. Revenue needed = profit + expenses = ${m.fmt(m.toMinor(profit))} + ${m.fmt(m.toMinor(p.expenses))} = ${m.fmt(m.toMinor(revenue))}`,
        `3. Billable hours = (52 − ${num(p.weeksOff)} weeks) × ${num(p.hoursPerWeek)} h = ${num(hours)} h`,
        `4. Hourly rate = ${m.fmt(m.toMinor(revenue))} ÷ ${num(hours)} h = ${m.fmt(m.toMinor(hourly))}`, '',
        'Estimate: tax is simplified to one flat rate on profit. Check your local tax rules.'].join('\n'); },
    examples: [{ input: undefined, check: (o) => o.startsWith('Required hourly rate: $74.78') && o.includes('Required day rate (8 h): $598.26') && o.includes('= 1150 h') }] }),
  freelance({ id: 'calc.project-quote', slug: 'project-quote-builder', title: 'Project quote builder', summary: 'Turn line items (description, quantity, rate) into a plain-text quote with subtotal, discount, tax and total.', tags: ['quote', 'estimate', 'pricing', 'clients'], input: 'text',
    params: [{ id: 'title', label: 'Project title', kind: 'string', default: '', maxLength: 200 }, { id: 'client', label: 'Prepared for', kind: 'string', default: '', maxLength: 200 },
      { id: 'discountPercent', label: 'Discount (%)', kind: 'number', default: 0, min: 0, max: 100 }, { id: 'taxPercent', label: 'Tax (%)', kind: 'number', default: 0, min: 0, max: 100 }, CURRENCY],
    run: (s, p) => { const m = money(p.currency); const items = parseItems(s, m); const tt = totals(items, p.discountPercent, p.taxPercent);
      const head = [`QUOTE${p.title.trim() ? ' — ' + p.title.trim() : ''}`, ...(p.client.trim() ? [`Prepared for: ${p.client.trim()}`] : []), `Currency: ${m.code}`, ''];
      const rows = [['Item', 'Qty', 'Rate', 'Amount'], ...items.map((x) => [x.description, num(x.qty), m.fmt(x.rateMinor), m.fmt(x.amount)])];
      const sums = [['Subtotal', m.fmt(tt.subtotal)], ...(p.discountPercent ? [[`Discount (${pct(p.discountPercent)})`, '-' + m.fmt(tt.discount)]] : []), ...(p.taxPercent ? [[`Tax (${pct(p.taxPercent)})`, m.fmt(tt.tax)]] : []), ['Total', m.fmt(tt.total)]];
      return [...head, table(rows, ['l', 'r', 'r', 'r']), '', table(sums, ['l', 'r']), '', 'Each line is rounded to the smallest currency unit; discount and tax are rounded once on the totals.'].join('\n'); },
    examples: [
      { input: ITEMS_EXAMPLE, params: { discountPercent: 10, taxPercent: 12, title: 'Brand refresh' }, check: (o) => o.startsWith('QUOTE — Brand refresh') && /Subtotal\s+\$1,132\.50/.test(o) && /Discount \(10%\)\s+-\$113\.25/.test(o) && /Tax \(12%\)\s+\$122\.31/.test(o) && /Total\s+\$1,141\.56/.test(o) },
      { input: 'Consulting | 2 | 1,000\nTravel, 1, 15', params: { currency: 'jpy' }, check: (o) => /Total\s+¥2,015/.test(o) },
      { input: 'Just a description with no numbers', error: 'INPUT' },
    ] }),
  freelance({ id: 'calc.invoice-text', slug: 'invoice-text-generator', title: 'Invoice text generator', summary: 'Create a clean plain-text or Markdown invoice from your details, client, line items, dates and tax. No legal boilerplate added.', tags: ['invoice', 'billing', 'markdown', 'clients'], input: 'text',
    params: [{ id: 'from', label: 'From (your name and details)', kind: 'textarea', default: '', maxLength: 2000 }, { id: 'to', label: 'Bill to', kind: 'textarea', default: '', maxLength: 2000 },
      { id: 'number', label: 'Invoice number', kind: 'string', default: '', maxLength: 60 }, { id: 'issued', label: 'Issue date (YYYY-MM-DD)', kind: 'string', default: '', maxLength: 10 },
      { id: 'due', label: 'Due date (YYYY-MM-DD)', kind: 'string', default: '', maxLength: 10 }, { id: 'taxPercent', label: 'Tax (%)', kind: 'number', default: 0, min: 0, max: 100 }, CURRENCY,
      { id: 'notes', label: 'Notes / payment instructions', kind: 'textarea', default: '', maxLength: 4000 },
      { id: 'format', label: 'Format', kind: 'enum', default: 'text', options: [{ value: 'text', label: 'Plain text' }, { value: 'markdown', label: 'Markdown' }] }],
    run: (s, p) => { const m = money(p.currency); const items = parseItems(s, m); const tt = totals(items, 0, p.taxPercent);
      const issued = p.issued.trim() ? isoDate(parseDate(p.issued, 'Issue date', 'issued')) : '', due = p.due.trim() ? isoDate(parseDate(p.due, 'Due date', 'due')) : '';
      const md = p.format === 'markdown', cell = (x) => String(x).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
      const meta = [p.number.trim() && ['Invoice number', p.number.trim()], issued && ['Issue date', issued], due && ['Due date', due]].filter(Boolean);
      const block = (label, text) => text.trim() ? (md ? [`**${label}**  `, ...lines(text.trim()).map((l) => l + '  ')] : [`${label}:`, ...lines(text.trim()).map((l) => '  ' + l)]).concat('') : [];
      const out = [md ? `# Invoice${p.number.trim() ? ' ' + p.number.trim() : ''}` : `INVOICE${p.number.trim() ? ' ' + p.number.trim() : ''}`, ''];
      if (meta.length) out.push(...meta.map(([k, v]) => md ? `- **${k}:** ${v}` : `${k}: ${v}`), '');
      out.push(...block('From', p.from), ...block('Bill to', p.to));
      if (md) {
        out.push('| Item | Qty | Rate | Amount |', '| --- | ---: | ---: | ---: |', ...items.map((x) => `| ${cell(x.description)} | ${num(x.qty)} | ${m.fmt(x.rateMinor)} | ${m.fmt(x.amount)} |`), '',
          `**Subtotal:** ${m.fmt(tt.subtotal)}  `, ...(p.taxPercent ? [`**Tax (${pct(p.taxPercent)}):** ${m.fmt(tt.tax)}  `] : []), `**Total due (${m.code}):** ${m.fmt(tt.total)}`);
      } else {
        out.push(table([['Item', 'Qty', 'Rate', 'Amount'], ...items.map((x) => [x.description, num(x.qty), m.fmt(x.rateMinor), m.fmt(x.amount)])], ['l', 'r', 'r', 'r']), '',
          table([['Subtotal', m.fmt(tt.subtotal)], ...(p.taxPercent ? [[`Tax (${pct(p.taxPercent)})`, m.fmt(tt.tax)]] : []), [`Total due (${m.code})`, m.fmt(tt.total)]], ['l', 'r']));
      }
      if (p.notes.trim()) out.push('', ...block('Notes', p.notes));
      return out.join('\n').trimEnd(); },
    examples: [
      { input: ITEMS_EXAMPLE, params: { number: 'INV-007', due: '2026-01-31', taxPercent: 10, format: 'markdown', from: 'Ana Cruz\nana@example.com' }, check: (o) => o.startsWith('# Invoice INV-007') && o.includes('- **Due date:** 2026-01-31') && o.includes('| Website pages | 5 | $120.50 | $602.50 |') && o.includes('**Tax (10%):** $113.25') && o.includes('**Total due (USD):** $1,245.75') },
      { input: 'Work, 1, 10', params: { due: '2026-02-30' }, error: 'PARAM' },
    ] }),
  freelance({ id: 'calc.late-fee', slug: 'late-payment-interest-calculator', title: 'Late payment interest calculator', summary: 'Calculate simple interest on an overdue invoice for a number of days late, plus an optional flat late fee.', tags: ['invoice', 'interest', 'late fee'],
    params: [{ id: 'amount', label: 'Overdue amount', kind: 'number', default: 1000, min: 0, max: 1e12 }, { id: 'rate', label: 'Annual interest rate (%)', kind: 'number', default: 10, min: 0, max: 1000 },
      { id: 'days', label: 'Days late', kind: 'int', default: 30, min: 0, max: 36500 }, { id: 'basis', label: 'Day-count basis', kind: 'enum', default: '365', options: [{ value: '365', label: 'Actual/365' }, { value: '360', label: 'Actual/360' }] },
      { id: 'flatFee', label: 'Flat late fee', kind: 'number', default: 0, min: 0, max: 1e9 }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); const P = m.toMinor(p.amount); const interest = roundHalf(P * (p.rate / 100) * p.days / Number(p.basis)); const fee = m.toMinor(p.flatFee);
      return [`Interest: ${m.fmt(interest)}`, ...(fee ? [`Flat fee: ${m.fmt(fee)}`] : []), `Total now due: ${m.fmt(P + interest + fee)}`, '',
        `Simple interest = amount × annual rate × days ÷ ${p.basis} = ${m.fmt(P)} × ${pct(p.rate)} × ${p.days} ÷ ${p.basis} = ${m.fmt(interest)}`,
        'Check your contract and local law for the rate you may charge.'].join('\n'); },
    examples: [{ input: undefined, check: (o) => o.startsWith('Interest: $8.22\nTotal now due: $1,008.22') }, { input: undefined, params: { basis: '360', days: 90, flatFee: 25 }, check: (o) => o.includes('Interest: $25.00') && o.includes('Total now due: $1,050.00') }] }),
  freelance({ id: 'calc.margin', slug: 'profit-margin-markup-calculator', title: 'Profit margin and markup calculator', summary: 'Find profit, margin and markup from cost and price, or the selling price for a target margin or markup.', tags: ['pricing', 'profit', 'business'],
    params: [{ id: 'mode', label: 'I know', kind: 'enum', default: 'price', options: [{ value: 'price', label: 'Cost and price' }, { value: 'margin', label: 'Cost and target margin %' }, { value: 'markup', label: 'Cost and target markup %' }] },
      { id: 'cost', label: 'Cost', kind: 'number', default: 60, min: 0, max: 1e12 }, { id: 'price', label: 'Selling price', kind: 'number', default: 100, min: 0, max: 1e12 }, { id: 'percent', label: 'Target margin or markup (%)', kind: 'number', default: 40, min: 0, max: 1e6 }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); let price = p.price;
      if (p.mode === 'margin') { if (p.percent >= 100) fail('PARAM', 'Margin must be below 100%.', { param: 'percent' }); price = p.cost / (1 - p.percent / 100); }
      if (p.mode === 'markup') price = p.cost * (1 + p.percent / 100);
      const profit = price - p.cost;
      return [`Cost: ${m.fmt(m.toMinor(p.cost))}`, `Price: ${m.fmt(m.toMinor(price))}`, `Profit: ${m.fmt(m.toMinor(profit))}`,
        `Margin: ${price ? fixed(profit / price * 100) + '%' : 'Unknown'} (profit ÷ price)`, `Markup: ${p.cost ? fixed(profit / p.cost * 100) + '%' : 'Unknown'} (profit ÷ cost)`].join('\n'); },
    examples: [{ input: undefined, output: 'Cost: $60.00\nPrice: $100.00\nProfit: $40.00\nMargin: 40% (profit ÷ price)\nMarkup: 66.67% (profit ÷ cost)' }, { input: undefined, params: { mode: 'margin', cost: 75, percent: 25 }, check: (o) => o.includes('Price: $100.00') && o.includes('Markup: 33.33%') }] }),
  freelance({ id: 'calc.break-even', slug: 'break-even-calculator', title: 'Break-even calculator', summary: 'Find how many units you must sell to cover fixed costs, from price and variable cost per unit.', tags: ['business', 'pricing', 'planning'],
    params: [{ id: 'fixed', label: 'Fixed costs', kind: 'number', default: 5000, min: 0, max: 1e12 }, { id: 'price', label: 'Price per unit', kind: 'number', default: 50, min: 0, max: 1e12 }, { id: 'variable', label: 'Variable cost per unit', kind: 'number', default: 30, min: 0, max: 1e12 }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); const cm = p.price - p.variable;
      if (cm <= 0) fail('PARAM', 'Price per unit must be higher than the variable cost per unit, or you never break even.', { param: 'price' });
      const exact = p.fixed / cm, units = Math.ceil(Number(exact.toFixed(9)));
      return [`Break-even: ${units.toLocaleString('en-US')} units`, `Revenue at break-even: ${m.fmt(m.toMinor(units * p.price))}`, `Contribution margin per unit: ${m.fmt(m.toMinor(cm))} (${fixed(cm / p.price * 100)}% of price)`, '',
        `Units = fixed costs ÷ (price − variable cost) = ${num(p.fixed)} ÷ ${num(cm)} = ${num(exact)}, rounded up to whole units.`].join('\n'); },
    examples: [{ input: undefined, check: (o) => o.startsWith('Break-even: 250 units\nRevenue at break-even: $12,500.00') }, { input: undefined, params: { price: 10, variable: 12 }, error: 'PARAM' }] }),
  freelance({ id: 'calc.discount', slug: 'discount-sale-price-calculator', title: 'Discount and sale price calculator', summary: 'Apply one or two stacked percentage discounts and optional sales tax to see the final price and your savings.', tags: ['shopping', 'pricing', 'sale'],
    params: [{ id: 'price', label: 'Original price', kind: 'number', default: 80, min: 0, max: 1e12 }, { id: 'discount', label: 'Discount (%)', kind: 'number', default: 25, min: 0, max: 100 },
      { id: 'extra', label: 'Extra discount on top (%)', kind: 'number', default: 0, min: 0, max: 100 }, { id: 'tax', label: 'Sales tax (%)', kind: 'number', default: 0, min: 0, max: 100 }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); const P = m.toMinor(p.price); const a = P - roundHalf(P * p.discount / 100); const b = a - roundHalf(a * p.extra / 100); const tax = roundHalf(b * p.tax / 100);
      return [`Sale price: ${m.fmt(b)}`, ...(p.tax ? [`Tax (${pct(p.tax)}): ${m.fmt(tax)}`, `Final price: ${m.fmt(b + tax)}`] : []), `You save: ${m.fmt(P - b)} (${P ? fixed((P - b) / P * 100) : 0}% off the original)`,
        ...(p.extra ? ['', `Stacked discounts multiply: ${pct(p.discount)} then ${pct(p.extra)} is not the same as ${pct(p.discount + p.extra)}.`] : [])].join('\n'); },
    examples: [{ input: undefined, output: 'Sale price: $60.00\nYou save: $20.00 (25% off the original)' }, { input: undefined, params: { price: 100, discount: 20, extra: 10, tax: 5 }, check: (o) => o.startsWith('Sale price: $72.00\nTax (5%): $3.60\nFinal price: $75.60\nYou save: $28.00 (28% off') }] }),
  freelance({ id: 'calc.currency-convert', slug: 'currency-amount-converter', title: 'Currency converter (your rate)', summary: 'Convert and format an amount between two currencies using an exchange rate you enter. No live rates are fetched.', tags: ['currency', 'exchange', 'format', 'international'],
    params: [{ id: 'amount', label: 'Amount', kind: 'number', default: 100, min: -1e15, max: 1e15 }, { id: 'from', label: 'From currency', kind: 'string', default: 'USD', maxLength: 3 }, { id: 'to', label: 'To currency', kind: 'string', default: 'EUR', maxLength: 3 },
      { id: 'rate', label: 'Exchange rate (1 From = ? To)', kind: 'number', default: 1, min: 0, max: 1e9, help: 'Enter today’s rate from your bank or payment provider.' },
      { id: 'locale', label: 'Number style', kind: 'enum', default: 'en-US', options: ['en-US', 'en-GB', 'en-IN', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR', 'ja-JP', 'fil-PH'].map((v) => ({ value: v, label: v })) }],
    run: (_, p) => { const a = money(p.from, p.locale), b = money(p.to, p.locale); if (!p.rate) fail('PARAM', 'Enter an exchange rate above 0.', { param: 'rate' });
      const src = a.toMinor(p.amount), out = b.toMinor(src / a.scale * p.rate);
      return [`${a.fmt(src)} ${a.code} = ${b.fmt(out)} ${b.code}`, '', `Rate used: 1 ${a.code} = ${num(p.rate)} ${b.code} (1 ${b.code} = ${num(1 / p.rate)} ${a.code})`,
        'This tool has no live exchange rates: the rate is the one you entered. Banks and payment apps may add fees or use a different rate.'].join('\n'); },
    examples: [{ input: undefined, params: { amount: 1234.5, from: 'usd', to: 'JPY', rate: 151.234 }, check: (o) => o.startsWith('$1,234.50 USD = ¥186,698 JPY') }, { input: undefined, params: { to: 'EURO' }, error: 'PARAM' }] }),
  freelance({ id: 'calc.meeting-cost', slug: 'meeting-cost-calculator', title: 'Meeting cost calculator', summary: 'Estimate what a recurring meeting costs per session, week and year from attendees, hourly cost and length.', tags: ['meetings', 'productivity', 'business'],
    params: [{ id: 'attendees', label: 'Attendees', kind: 'int', default: 6, min: 1, max: 100000 }, { id: 'hourly', label: 'Average hourly cost per person', kind: 'number', default: 50, min: 0, max: 1e7 },
      { id: 'minutes', label: 'Length (minutes)', kind: 'number', default: 60, min: 1, max: 1440 }, { id: 'perWeek', label: 'Meetings per week', kind: 'number', default: 1, min: 0, max: 100 },
      { id: 'weeks', label: 'Weeks per year it runs', kind: 'int', default: 52, min: 1, max: 53 }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); const one = m.toMinor(p.attendees * p.hourly * p.minutes / 60); const week = roundHalf(one * p.perWeek);
      return [`Per meeting: ${m.fmt(one)}`, `Per week: ${m.fmt(week)}`, `Per year (${p.weeks} weeks): ${m.fmt(roundHalf(week * p.weeks))}`, `People-hours per year: ${num(p.attendees * p.minutes / 60 * p.perWeek * p.weeks)}`, '',
        `${p.attendees} people × ${m.fmt(m.toMinor(p.hourly))}/h × ${num(p.minutes)} min ÷ 60 = ${m.fmt(one)} per meeting.`].join('\n'); },
    examples: [{ input: undefined, check: (o) => o.startsWith('Per meeting: $300.00\nPer week: $300.00\nPer year (52 weeks): $15,600.00\nPeople-hours per year: 312') }] }),

  // ---- marketing ---------------------------------------------------------------------------
  marketing({ id: 'calc.utm-builder', slug: 'utm-link-builder', title: 'UTM link builder', summary: 'Add utm_source, utm_medium, utm_campaign, utm_term and utm_content to one or more URLs with correct encoding.', tags: ['utm', 'analytics', 'campaign', 'url'], input: 'text',
    params: [{ id: 'source', label: 'utm_source (e.g. newsletter)', kind: 'string', default: '', required: true, maxLength: 200 }, { id: 'medium', label: 'utm_medium (e.g. email)', kind: 'string', default: '', maxLength: 200 },
      { id: 'campaign', label: 'utm_campaign', kind: 'string', default: '', maxLength: 200 }, { id: 'term', label: 'utm_term', kind: 'string', default: '', maxLength: 200 }, { id: 'content', label: 'utm_content', kind: 'string', default: '', maxLength: 200 },
      { id: 'lowercase', label: 'Lower-case values', kind: 'bool', default: true }],
    run: (s, p) => { const out = [];
      lines(requireText(s)).forEach((raw, i) => { const l = raw.trim(); if (!l) return; let u;
        try { u = new URL(l); } catch { fail('INPUT', `Line ${i + 1}: not a full URL. Start it with https://.`, { line: i + 1 }); }
        if (u.protocol !== 'https:' && u.protocol !== 'http:') fail('INPUT', `Line ${i + 1}: only http and https links can carry UTM tags.`, { line: i + 1 });
        for (const k of ['source', 'medium', 'campaign', 'term', 'content']) { const v = p[k].trim(); if (v) u.searchParams.set('utm_' + k, p.lowercase ? v.toLowerCase() : v); }
        out.push(u.href); });
      if (!out.length) fail('INPUT', 'Enter at least one URL.'); return out.join('\n'); },
    examples: [
      { input: 'https://example.com/page?x=1#top', params: { source: 'Newsletter', medium: 'email', campaign: 'spring sale' }, output: 'https://example.com/page?x=1&utm_source=newsletter&utm_medium=email&utm_campaign=spring+sale#top' },
      { input: 'https://a.example/?utm_source=old&q=a b', params: { source: 'x&y', lowercase: false }, output: 'https://a.example/?utm_source=x%26y&q=a+b' },
      { input: 'example.com/no-scheme', params: { source: 'x' }, error: 'INPUT' },
    ] }),
  marketing({ id: 'calc.meta-tags', slug: 'meta-open-graph-tag-generator', title: 'Meta and Open Graph tag generator', summary: 'Generate escaped HTML title, description, canonical, Open Graph and Twitter card tags for a web page.', tags: ['seo', 'open graph', 'social', 'html'],
    params: [{ id: 'title', label: 'Page title', kind: 'string', default: '', required: true, maxLength: 300 }, { id: 'description', label: 'Description', kind: 'textarea', default: '', maxLength: 1000 },
      { id: 'url', label: 'Canonical URL', kind: 'string', default: '', maxLength: 2000 }, { id: 'image', label: 'Share image URL', kind: 'string', default: '', maxLength: 2000 }, { id: 'imageAlt', label: 'Share image alt text', kind: 'string', default: '', maxLength: 420 },
      { id: 'siteName', label: 'Site name', kind: 'string', default: '', maxLength: 200 }, { id: 'type', label: 'og:type', kind: 'enum', default: 'website', options: [{ value: 'website', label: 'website' }, { value: 'article', label: 'article' }, { value: 'profile', label: 'profile' }] },
      { id: 'card', label: 'Twitter card', kind: 'enum', default: 'summary_large_image', options: [{ value: 'summary_large_image', label: 'Large image' }, { value: 'summary', label: 'Summary' }] }],
    run: (_, p) => { const title = p.title.trim(), desc = p.description.trim().replace(/\s+/g, ' ');
      const url = p.url.trim() ? httpUrl(p.url, 'Canonical URL', 'url') : '', image = p.image.trim() ? httpUrl(p.image, 'Share image URL', 'image') : '';
      const meta = (attr, k, v) => (v ? `<meta ${attr}="${k}" content="${escAttr(v)}">` : null);
      return [`<title>${escAttr(title)}</title>`, meta('name', 'description', desc), url && `<link rel="canonical" href="${escAttr(url)}">`,
        meta('property', 'og:type', p.type), meta('property', 'og:title', title), meta('property', 'og:description', desc), meta('property', 'og:url', url), meta('property', 'og:site_name', p.siteName.trim()),
        meta('property', 'og:image', image), image && meta('property', 'og:image:alt', p.imageAlt.trim()),
        meta('name', 'twitter:card', p.card), meta('name', 'twitter:title', title), meta('name', 'twitter:description', desc), meta('name', 'twitter:image', image), image && meta('name', 'twitter:image:alt', p.imageAlt.trim())].filter(Boolean).join('\n'); },
    examples: [
      { input: undefined, params: { title: 'Tom & Jerry "Free" <Tools>', description: 'Fast, private tools.', url: 'https://example.com/tools/' }, output: '<title>Tom &amp; Jerry &quot;Free&quot; &lt;Tools&gt;</title>\n<meta name="description" content="Fast, private tools.">\n<link rel="canonical" href="https://example.com/tools/">\n<meta property="og:type" content="website">\n<meta property="og:title" content="Tom &amp; Jerry &quot;Free&quot; &lt;Tools&gt;">\n<meta property="og:description" content="Fast, private tools.">\n<meta property="og:url" content="https://example.com/tools/">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="Tom &amp; Jerry &quot;Free&quot; &lt;Tools&gt;">\n<meta name="twitter:description" content="Fast, private tools.">' },
      { input: undefined, params: { title: 'X', image: 'javascript:alert(1)' }, error: 'PARAM' },
    ] }),
  marketing({ id: 'calc.robots-txt', slug: 'robots-txt-generator', title: 'robots.txt generator', summary: 'Build a robots.txt file with user-agent groups, Allow and Disallow paths and sitemap links, validated for common mistakes.', tags: ['seo', 'robots', 'crawlers', 'web'],
    params: [{ id: 'agents', label: 'User agents (one per line)', kind: 'textarea', default: '*', maxLength: 5000 }, { id: 'disallow', label: 'Disallow paths (one per line)', kind: 'textarea', default: '', maxLength: 20000 },
      { id: 'allow', label: 'Allow paths (one per line)', kind: 'textarea', default: '', maxLength: 20000 }, { id: 'sitemaps', label: 'Sitemap URLs (one per line)', kind: 'textarea', default: '', maxLength: 20000 },
      { id: 'blockAll', label: 'Block everything for these agents', kind: 'bool', default: false }],
    run: (_, p) => { const list = (x) => lines(x).map((l) => l.trim()).filter(Boolean);
      const agents = list(p.agents); if (!agents.length) fail('PARAM', 'Add at least one user agent, such as *.', { param: 'agents' });
      for (const a of agents) if (!/^[A-Za-z0-9_*. -]{1,100}$/.test(a)) fail('PARAM', `User agent “${a.slice(0, 40)}” may only contain letters, digits, spaces, _ - . and *.`, { param: 'agents' });
      const paths = (k) => list(p[k]).map((x) => { if (!/^[/*][^\s#]*$/.test(x) || x.length > 2000) fail('PARAM', `Path “${x.slice(0, 40)}” must start with / or * and contain no spaces.`, { param: k }); return x; });
      const dis = p.blockAll ? ['/'] : paths('disallow'), allow = p.blockAll ? [] : paths('allow');
      const maps = list(p.sitemaps).map((u) => httpUrl(u, 'Sitemap URL', 'sitemaps'));
      return [...agents.map((a) => `User-agent: ${a}`), ...allow.map((x) => `Allow: ${x}`), ...(dis.length ? dis.map((x) => `Disallow: ${x}`) : ['Disallow:']), ...(maps.length ? ['', ...maps.map((u) => `Sitemap: ${u}`)] : [])].join('\n') + '\n'; },
    examples: [
      { input: undefined, params: { disallow: '/admin/\n/cart', allow: '/admin/help', sitemaps: 'https://example.com/sitemap.xml' }, output: 'User-agent: *\nAllow: /admin/help\nDisallow: /admin/\nDisallow: /cart\n\nSitemap: https://example.com/sitemap.xml\n' },
      { input: undefined, output: 'User-agent: *\nDisallow:\n' },
      { input: undefined, params: { disallow: 'admin' }, error: 'PARAM' },
    ] }),
  marketing({ id: 'calc.length-check', slug: 'text-length-limit-checker', title: 'Text length limit checker', summary: 'Check posts, titles or link previews against a character limit you set, counting characters, bytes and words.', tags: ['social', 'seo', 'copywriting', 'count'], input: 'text',
    params: [{ id: 'limit', label: 'Character limit (use your platform’s current limit)', kind: 'int', default: 160, min: 1, max: 1000000 }, { id: 'perLine', label: 'Check each line separately', kind: 'bool', default: false }],
    run: (s, p) => { const x = requireText(s);
      const check = (v) => { const g = graphemes(v).length; return `${g} / ${p.limit} characters — ${g <= p.limit ? `${p.limit - g} left` : `over by ${g - p.limit}`}`; };
      if (p.perLine) return lines(x).filter((l) => l.trim()).map((l, i) => `Line ${i + 1}: ${check(l)}`).join('\n') || 'No lines to check.';
      return [check(x), `Words: ${words(x).length}`, `Unicode code points: ${[...x].length}`, `UTF-16 code units: ${x.length}`, `UTF-8 bytes: ${new TextEncoder().encode(x).length}`, '',
        'Characters are counted as visible characters (an emoji counts as 1). Some platforms count emoji, links or accents differently.'].join('\n'); },
    examples: [{ input: 'Hi 👋🏽 there', params: { limit: 10 }, check: (o) => o.startsWith('10 / 10 characters — 0 left') && o.includes('UTF-16 code units: 13') }, { input: 'short\nthis one is long', params: { limit: 10, perLine: true }, output: 'Line 1: 5 / 10 characters — 5 left\nLine 2: 16 / 10 characters — over by 6' }] }),
  marketing({ id: 'calc.subject-line', slug: 'email-subject-line-checker', title: 'Email subject line checker', summary: 'Count characters, words, capitals, ALL-CAPS words, exclamation marks and emoji in email subject lines. Facts only, no scores.', tags: ['email', 'copywriting', 'newsletter'], input: 'text',
    run: (s) => { const subjects = lines(requireText(s)).filter((l) => l.trim()); if (!subjects.length) fail('INPUT', 'Enter one subject line per line.');
      return subjects.slice(0, 1000).map((l, i) => { const g = graphemes(l); const letters = l.match(/[\p{Lu}\p{Ll}]/gu) || [], upper = l.match(/\p{Lu}/gu) || [];
        const caps = words(l).filter((w) => /^\p{Lu}{2,}$/u.test(w)).length, emoji = g.filter((c) => /\p{Extended_Pictographic}/u.test(c)).length;
        return [`Subject ${i + 1}: ${l.trim()}`, `  Characters: ${g.length}`, `  Words: ${words(l).length}`, `  Capital letters: ${upper.length} of ${letters.length} letters (${letters.length ? Math.round(upper.length / letters.length * 100) : 0}%)`,
          `  ALL-CAPS words: ${caps}`, `  Exclamation marks: ${(l.match(/!/g) || []).length}`, `  Question marks: ${(l.match(/\?/g) || []).length}`, `  Emoji: ${emoji}`, ...(l !== l.trim() ? ['  Has leading or trailing spaces'] : [])].join('\n'); }).join('\n\n'); },
    examples: [{ input: 'FREE gift inside!!! 🎁', output: 'Subject 1: FREE gift inside!!! 🎁\n  Characters: 21\n  Words: 3\n  Capital letters: 4 of 14 letters (29%)\n  ALL-CAPS words: 1\n  Exclamation marks: 3\n  Question marks: 0\n  Emoji: 1' }] }),

  // ---- productivity ------------------------------------------------------------------------
  productivity({ id: 'calc.percentage', slug: 'percentage-calculator', title: 'Percentage calculator', summary: 'Work out X% of Y, what percent X is of Y, the percentage change from X to Y, or Y increased by X%.', tags: ['percent', 'math', 'everyday'],
    params: [{ id: 'mode', label: 'Calculate', kind: 'enum', default: 'of', options: [{ value: 'of', label: 'X% of Y' }, { value: 'what', label: 'X is what % of Y' }, { value: 'change', label: '% change from X to Y' }, { value: 'add', label: 'Y increased by X%' }, { value: 'sub', label: 'Y decreased by X%' }] },
      { id: 'x', label: 'X', kind: 'number', default: 15, min: -1e15, max: 1e15 }, { id: 'y', label: 'Y', kind: 'number', default: 80, min: -1e15, max: 1e15 }],
    run: (_, p) => { const { x, y } = p;
      switch (p.mode) {
        case 'of': return `${num(x)}% of ${num(y)} = ${num(x / 100 * y)}`;
        case 'what': if (!y) fail('PARAM', 'Y cannot be 0 here.', { param: 'y' }); return `${num(x)} is ${num(x / y * 100)}% of ${num(y)}`;
        case 'change': { if (!x) fail('PARAM', 'X cannot be 0 for a percentage change.', { param: 'x' }); const c = (y - x) / Math.abs(x) * 100; return `From ${num(x)} to ${num(y)} is a ${c >= 0 ? 'increase' : 'decrease'} of ${num(Math.abs(c))}% (difference ${num(y - x)})`; }
        case 'add': return `${num(y)} increased by ${num(x)}% = ${num(y * (1 + x / 100))}`;
        default: return `${num(y)} decreased by ${num(x)}% = ${num(y * (1 - x / 100))}`;
      } },
    examples: [{ input: undefined, output: '15% of 80 = 12' }, { input: undefined, params: { mode: 'change', x: 80, y: 60 }, output: 'From 80 to 60 is a decrease of 25% (difference -20)' }, { input: undefined, params: { mode: 'what', x: 1, y: 3 }, output: '1 is 33.3333333333% of 3' }] }),
  productivity({ id: 'calc.tip-split', slug: 'tip-bill-splitter', title: 'Tip and bill splitter', summary: 'Add a tip to a bill and split it between people so the shares add up exactly to the total, to the cent.', tags: ['restaurant', 'split', 'everyday'],
    params: [{ id: 'bill', label: 'Bill amount', kind: 'number', default: 100, min: 0, max: 1e9 }, { id: 'tip', label: 'Tip (%)', kind: 'number', default: 15, min: 0, max: 100 }, { id: 'people', label: 'People', kind: 'int', default: 3, min: 1, max: 1000 },
      { id: 'roundUp', label: 'Round each share up to a whole unit', kind: 'bool', default: false }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); const bill = m.toMinor(p.bill), tip = roundHalf(bill * p.tip / 100), total = bill + tip;
      const out = [`Tip (${pct(p.tip)}): ${m.fmt(tip)}`, `Total: ${m.fmt(total)}`];
      if (p.roundUp) { const share = Math.ceil(total / p.people / m.scale) * m.scale; out.push(`Each of ${p.people} pays: ${m.fmt(share)}`, `Collected: ${m.fmt(share * p.people)} (tip becomes ${m.fmt(share * p.people - bill)})`); }
      else { const base = Math.floor(total / p.people), extra = total - base * p.people;
        out.push(extra ? `${plural(p.people - extra, 'person')} pay ${m.fmt(base)}; ${plural(extra, 'person')} pay ${m.fmt(base + 1)} (shares add up exactly)`.replace(/1 persons? pay/g, (x) => x.replace('pay', 'pays')).replace(/persons/g, 'people') : `Each of ${p.people} pays: ${m.fmt(base)}`); }
      return out.join('\n'); },
    examples: [{ input: undefined, output: 'Tip (15%): $15.00\nTotal: $115.00\n2 people pay $38.33; 1 person pays $38.34 (shares add up exactly)' }, { input: undefined, params: { roundUp: true }, output: 'Tip (15%): $15.00\nTotal: $115.00\nEach of 3 pays: $39.00\nCollected: $117.00 (tip becomes $17.00)' }] }),
  productivity({ id: 'calc.unit-convert', slug: 'unit-converter', title: 'Unit converter', summary: 'Convert length, mass, temperature, volume, area, speed and data sizes using exact definitions; optionally list every unit.', tags: ['units', 'metric', 'imperial', 'education'],
    params: [{ id: 'value', label: 'Value', kind: 'number', default: 1, min: -1e300, max: 1e300 }, { id: 'from', label: 'From', kind: 'enum', default: 'length:mi', options: UNIT_OPTIONS },
      { id: 'to', label: 'To', kind: 'enum', default: 'length:km', options: [{ value: 'all', label: 'All units of this kind' }, ...UNIT_OPTIONS] }],
    run: (_, p) => { const [cat, a] = p.from.split(':');
      const targets = p.to === 'all' ? Object.keys(UNITS[cat].u).filter((k) => k !== a).map((k) => `${cat}:${k}`) : [p.to];
      const out = targets.map((to) => `${num(p.value)} ${a} = ${num(convertUnit(p.value, p.from, to))} ${to.split(':')[1]}`);
      return out.join('\n') + (cat === 'data' ? '\n\nkB/MB/GB/TB are powers of 1000; KiB/MiB/GiB/TiB are powers of 1024.' : cat === 'volume' ? '\n\nUS and UK (imperial) fluid ounces, pints and gallons differ.' : ''); },
    examples: [{ input: undefined, output: '1 mi = 1.609344 km' }, { input: undefined, params: { value: 100, from: 'temperature:C', to: 'temperature:F' }, output: '100 C = 212 F' }, { input: undefined, params: { from: 'mass:kg', to: 'length:m' }, error: 'PARAM' }, { input: undefined, params: { value: 1, from: 'data:GiB', to: 'data:MB' }, output: '1 GiB = 1073.741824 MB\n\nkB/MB/GB/TB are powers of 1000; KiB/MiB/GiB/TiB are powers of 1024.' }] }),
  productivity({ id: 'calc.timezone', slug: 'time-zone-converter', title: 'Time zone converter', summary: 'Convert a date and time from one IANA time zone to one or more others, handling daylight-saving changes.', tags: ['time zone', 'meetings', 'remote', 'travel'],
    params: [{ id: 'datetime', label: 'Date and time (YYYY-MM-DD HH:MM)', kind: 'string', default: '2026-03-15 09:00', maxLength: 20 }, { id: 'from', label: 'From time zone', kind: 'string', default: 'America/New_York', maxLength: 64 },
      { id: 'to', label: 'To time zones (comma-separated)', kind: 'string', default: 'Europe/London, Asia/Manila', maxLength: 1000 }],
    run: (_, p) => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(p.datetime.trim());
      if (!m) fail('PARAM', 'Write the date and time as YYYY-MM-DD HH:MM, for example 2026-03-15 09:00.', { param: 'datetime' });
      parseDate(`${m[1]}-${m[2]}-${m[3]}`, 'Date', 'datetime'); if (+m[4] > 23 || +m[5] > 59) fail('PARAM', 'Hours must be 00–23 and minutes 00–59.', { param: 'datetime' });
      const src = zoneFormatter(p.from); const r = zonedToInstant(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), src.f);
      const targets = p.to.split(',').map((z) => z.trim()).filter(Boolean); if (!targets.length) fail('PARAM', 'Add at least one target time zone.', { param: 'to' }); if (targets.length > 50) fail('PARAM', 'Use at most 50 target time zones.', { param: 'to' });
      const row = (z) => `${wallLabel(z.f, r.ms)} ${offsetLabel(offsetAt(z.f, r.ms))}  ${z.zone}`;
      return [`From: ${row(src)}`, ...(r.note ? [`Note: ${r.note}`] : []), '', ...targets.map((z) => row(zoneFormatter(z))), '', `UTC: ${new Date(r.ms).toISOString().slice(0, 16).replace('T', ' ')}`].join('\n'); },
    examples: [
      { input: undefined, output: 'From: 2026-03-15 09:00 Sun UTC-04:00  America/New_York\n\n2026-03-15 13:00 Sun UTC+00:00  Europe/London\n2026-03-15 21:00 Sun UTC+08:00  Asia/Manila\n\nUTC: 2026-03-15 13:00' },
      { input: undefined, params: { datetime: '2026-03-08 02:30', to: 'UTC' }, check: (o) => o.includes('does not exist') && o.includes('UTC: 2026-03-08 07:30') },
      { input: undefined, params: { from: 'Mars/Olympus' }, error: 'PARAM' },
    ] }),
  productivity({ id: 'calc.date-diff', slug: 'date-difference-calculator', title: 'Date difference calculator', summary: 'Count the days, weeks, months and Monday–Friday business days between two dates.', tags: ['dates', 'calendar', 'planning', 'deadline'],
    params: [{ id: 'start', label: 'Start date (YYYY-MM-DD)', kind: 'string', default: '2026-01-01', maxLength: 10 }, { id: 'end', label: 'End date (YYYY-MM-DD)', kind: 'string', default: '2026-12-31', maxLength: 10 },
      { id: 'includeEnd', label: 'Include the end date', kind: 'bool', default: false }],
    run: (_, p) => { let a = parseDate(p.start, 'Start date', 'start'), b = parseDate(p.end, 'End date', 'end'); const neg = b < a; if (neg) [a, b] = [b, a];
      const endX = b + (p.includeEnd ? 1 : 0), days = endX - a, c = calendarDiff(a, endX);
      return [`From ${dateLabel(a)} to ${dateLabel(b)}${neg ? ' (dates were swapped)' : ''}`, '', `Days: ${days.toLocaleString('en-US')}${p.includeEnd ? ' (end date included)' : ''}`, `Weeks: ${Math.floor(days / 7)} weeks and ${plural(days % 7, 'day')}`,
        `Calendar: ${plural(c.years, 'year')}, ${plural(c.months, 'month')}, ${plural(c.days, 'day')}`, `Business days (Mon–Fri): ${businessDays(a, endX).toLocaleString('en-US')}`, '', 'Business days do not account for public holidays.'].join('\n'); },
    examples: [{ input: undefined, params: { start: '2026-01-05', end: '2026-01-19' }, check: (o) => o.includes('Days: 14\n') && o.includes('Weeks: 2 weeks and 0 days') && o.includes('Business days (Mon–Fri): 10') && o.includes('(Monday)') }, { input: undefined, check: (o) => o.includes('Days: 364') && o.includes('Business days (Mon–Fri): 260') }, { input: undefined, params: { start: '2026-13-01' }, error: 'PARAM' }] }),
  productivity({ id: 'calc.date-add', slug: 'add-days-to-date', title: 'Add or subtract days from a date', summary: 'Add or subtract days, weeks, months, years or business days from a date and see the resulting weekday.', tags: ['dates', 'calendar', 'deadline'],
    params: [{ id: 'date', label: 'Start date (YYYY-MM-DD)', kind: 'string', default: '2026-01-31', maxLength: 10 }, { id: 'amount', label: 'Amount (negative to subtract)', kind: 'int', default: 30, min: -1000000, max: 1000000 },
      { id: 'unit', label: 'Unit', kind: 'enum', default: 'days', options: ['days', 'weeks', 'months', 'years', 'business days'].map((v) => ({ value: v, label: v })) }],
    run: (_, p) => { const d = parseDate(p.date, 'Start date', 'date'); let r;
      if (p.unit === 'days') r = d + p.amount; else if (p.unit === 'weeks') r = d + p.amount * 7; else if (p.unit === 'months') r = addMonths(d, p.amount); else if (p.unit === 'years') r = addMonths(d, p.amount * 12);
      else { if (Math.abs(p.amount) > 100000) fail('PARAM', 'Use at most 100,000 business days.', { param: 'amount' }); r = d; let left = Math.abs(p.amount); const step = Math.sign(p.amount); while (left > 0) { r += step; const w = weekday(r); if (w !== 0 && w !== 6) left--; } }
      if (r < -719162 || r > 2932896) fail('PARAM', 'The result falls outside the years 0001–9999.');
      return [`${dateLabel(d)} ${p.amount < 0 ? '−' : '+'} ${Math.abs(p.amount)} ${p.unit} = ${dateLabel(r)}`, ...(p.unit === 'months' || p.unit === 'years' ? ['', 'If the day does not exist in the target month, the last day of that month is used.'] : []), ...(p.unit === 'business days' ? ['', 'Business days skip Saturdays and Sundays but not public holidays.'] : [])].join('\n'); },
    examples: [{ input: undefined, params: { amount: 1, unit: 'months' }, check: (o) => o.startsWith('2026-01-31 (Saturday) + 1 months = 2026-02-28 (Saturday)') }, { input: undefined, params: { date: '2026-01-02', amount: 3, unit: 'business days' }, check: (o) => o.includes('= 2026-01-07 (Wednesday)') }, { input: undefined, params: { date: '2024-02-29', amount: -1, unit: 'years' }, check: (o) => o.includes('= 2023-02-28') }] }),
  productivity({ id: 'calc.age', slug: 'age-calculator', title: 'Age calculator', summary: 'Calculate exact age in years, months and days on an “as of” date you choose, plus days until the next birthday.', tags: ['dates', 'birthday', 'age'],
    params: [{ id: 'birth', label: 'Date of birth (YYYY-MM-DD)', kind: 'string', default: '2000-02-29', maxLength: 10 }, { id: 'asOf', label: 'As of date (YYYY-MM-DD)', kind: 'string', default: '2026-01-01', maxLength: 10, required: true }],
    run: (_, p) => { const b = parseDate(p.birth, 'Date of birth', 'birth'), a = parseDate(p.asOf, 'As of date', 'asOf'); if (a < b) fail('PARAM', 'The “as of” date must be on or after the date of birth.', { param: 'asOf' });
      const c = calendarDiff(b, a), bd = ymd(b), now = ymd(a);
      const bday = (y) => Math.round(Date.UTC(y, bd.m - 1, bd.m === 2 && bd.d === 29 && !isLeap(y) ? 28 : bd.d) / DAY);
      let next = bday(now.y); if (next < a) next = bday(now.y + 1);
      return [`Age on ${isoDate(a)}: ${plural(c.years, 'year')}, ${plural(c.months, 'month')}, ${plural(c.days, 'day')}`, `Total: ${(a - b).toLocaleString('en-US')} days (${Math.floor((a - b) / 7).toLocaleString('en-US')} weeks)`,
        next === a ? 'Birthday: today' : `Next birthday: ${dateLabel(next)}, in ${plural(next - a, 'day')}`, ...(bd.m === 2 && bd.d === 29 ? ['', '29 February birthdays are shown on 28 February in non-leap years.'] : [])].join('\n'); },
    examples: [{ input: undefined, check: (o) => o.startsWith('Age on 2026-01-01: 25 years, 10 months, 3 days') && o.includes('Next birthday: 2026-02-28 (Saturday), in 58 days') }, { input: undefined, params: { birth: '1990-06-15', asOf: '2026-06-15' }, check: (o) => o.includes('36 years, 0 months, 0 days') && o.includes('Birthday: today') }] }),
  productivity({ id: 'calc.random', slug: 'random-number-dice-picker', title: 'Random number, dice and list picker', summary: 'Generate secure random integers, roll dice such as 2d6+3, or pick winners from a list, with or without repeats.', tags: ['random', 'dice', 'raffle', 'education'], permissions: ['crypto-random'], deterministic: false,
    params: [{ id: 'mode', label: 'Mode', kind: 'enum', default: 'number', options: [{ value: 'number', label: 'Random integers' }, { value: 'dice', label: 'Roll dice' }, { value: 'pick', label: 'Pick from a list' }] },
      { id: 'min', label: 'Minimum', kind: 'int', default: 1, min: -1e9, max: 1e9 }, { id: 'max', label: 'Maximum', kind: 'int', default: 100, min: -1e9, max: 1e9 }, { id: 'count', label: 'How many', kind: 'int', default: 1, min: 1, max: 10000 },
      { id: 'unique', label: 'No repeats', kind: 'bool', default: false }, { id: 'dice', label: 'Dice (e.g. 2d6+3, d20)', kind: 'string', default: '2d6', maxLength: 30 }, { id: 'items', label: 'List (one item per line)', kind: 'textarea', default: '', maxLength: 1000000 }],
    run: (_, p) => {
      if (p.mode === 'dice') { const m = /^(\d{1,3})?d(\d{1,4})([+-]\d{1,6})?$/i.exec(p.dice.replace(/\s+/g, ''));
        if (!m || !(+m[2] >= 2) || (m[1] && +m[1] < 1) || +(m[1] || 1) > 100) fail('PARAM', 'Write dice like 2d6, d20 or 3d8+2 (up to 100 dice with 2–9999 sides).', { param: 'dice' });
        const rolls = Array.from({ length: p.count }, () => { const r = Array.from({ length: +(m[1] || 1) }, () => randomBelow(+m[2]) + 1); const mod = +(m[3] || 0); return `${r.join(' + ')}${mod ? (mod > 0 ? ' + ' : ' − ') + Math.abs(mod) : ''} = ${r.reduce((a, b) => a + b, 0) + mod}`; });
        return rolls.join('\n'); }
      if (p.mode === 'pick') { const list = lines(p.items).map((l) => l.trim()).filter(Boolean); if (!list.length) fail('PARAM', 'Add the list items, one per line.', { param: 'items' });
        return sample(list.length, p.count, p.unique).map((i) => list[i]).join('\n'); }
      if (p.max < p.min) fail('PARAM', 'Maximum must be at least the minimum.', { param: 'max' });
      return sample(p.max - p.min + 1, p.count, p.unique).map((i) => p.min + i).join('\n'); },
    examples: [
      { input: undefined, params: { min: 1, max: 6, count: 50 }, check: (o) => o.split('\n').length === 50 && o.split('\n').every((x) => /^[1-6]$/.test(x)) },
      { input: undefined, params: { min: 1, max: 10, count: 10, unique: true }, check: (o) => o.split('\n').map(Number).sort((a, b) => a - b).join(',') === '1,2,3,4,5,6,7,8,9,10' },
      { input: undefined, params: { mode: 'dice', dice: '3d6+2' }, check: (o) => { const m = /= (\d+)$/.exec(o); return m && +m[1] >= 5 && +m[1] <= 20; } },
      { input: undefined, params: { mode: 'pick', items: 'a\nb\nc', count: 4, unique: true }, error: 'PARAM' },
    ] }),
  productivity({ id: 'calc.pomodoro', slug: 'pomodoro-planner', title: 'Pomodoro session planner', summary: 'Plan focus sessions and breaks for a block of time, with long breaks after a set number of sessions.', tags: ['focus', 'study', 'time management'],
    params: [{ id: 'total', label: 'Total time available (minutes)', kind: 'int', default: 120, min: 1, max: 1440 }, { id: 'work', label: 'Focus length (minutes)', kind: 'int', default: 25, min: 1, max: 240 },
      { id: 'short', label: 'Short break (minutes)', kind: 'int', default: 5, min: 0, max: 120 }, { id: 'long', label: 'Long break (minutes)', kind: 'int', default: 15, min: 0, max: 240 },
      { id: 'every', label: 'Long break after every N sessions', kind: 'int', default: 4, min: 1, max: 20 }, { id: 'start', label: 'Start time (HH:MM, optional)', kind: 'string', default: '', maxLength: 5 }],
    run: (_, p) => { const base = p.start.trim() ? parseClock(p.start, 'Start time', 'start') : null; const at = (m) => (base === null ? `+${hhmm(m)}` : hhmm(base + m));
      const out = []; let tm = 0, n = 0, focus = 0, rest = 0;
      while (tm < p.total) { const w = Math.min(p.work, p.total - tm); n++; out.push(`${at(tm)}–${at(tm + w)}  Focus ${n} (${w} min)`); tm += w; focus += w;
        const br = n % p.every === 0 ? p.long : p.short; if (tm + br >= p.total || !br) { if (!br) continue; break; }
        out.push(`${at(tm)}–${at(tm + br)}  ${n % p.every === 0 ? 'Long' : 'Short'} break (${br} min)`); tm += br; rest += br; }
      return [...out, '', `${plural(n, 'focus session')}: ${dur(focus)} focus, ${dur(rest)} breaks.`].join('\n'); },
    examples: [{ input: undefined, params: { total: 60, start: '09:00' }, output: '09:00–09:25  Focus 1 (25 min)\n09:25–09:30  Short break (5 min)\n09:30–09:55  Focus 2 (25 min)\n\n2 focus sessions: 50 min focus, 5 min breaks.' }, { input: undefined, params: { start: '9am' }, error: 'PARAM' }] }),

  // ---- education ----------------------------------------------------------------------------
  education({ id: 'calc.loan', slug: 'loan-amortization-schedule', title: 'Loan amortization schedule', summary: 'Estimate the fixed payment for a loan and build a full schedule of interest, principal and remaining balance.', tags: ['loan', 'mortgage', 'finance', 'estimate'],
    params: [{ id: 'principal', label: 'Loan amount', kind: 'number', default: 200000, min: 1, max: 1e12 }, { id: 'rate', label: 'Annual interest rate (%)', kind: 'number', default: 6, min: 0, max: 100 },
      { id: 'years', label: 'Term (years)', kind: 'number', default: 30, min: 0.1, max: 60 }, { id: 'perYear', label: 'Payments per year', kind: 'enum', default: '12', options: [{ value: '12', label: 'Monthly' }, { value: '26', label: 'Every two weeks' }, { value: '52', label: 'Weekly' }, { value: '4', label: 'Quarterly' }, { value: '1', label: 'Yearly' }] },
      { id: 'schedule', label: 'Show full schedule', kind: 'bool', default: true }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); const k = Number(p.perYear), n = Math.round(p.years * k), r = p.rate / 100 / k;
      if (n < 1 || n > 3120) fail('PARAM', 'The term must give between 1 and 3,120 payments.', { param: 'years' });
      let bal = m.toMinor(p.principal); const pay = r ? m.toMinor(bal / m.scale * r / (1 - (1 + r) ** -n)) : Math.ceil(bal / n);
      const rows = [['No.', 'Payment', 'Interest', 'Principal', 'Balance']]; let totalPaid = 0, totalInt = 0;
      for (let i = 1; i <= n && bal > 0; i++) { const int = roundHalf(bal * r); let prin = pay - int; if (i === n || prin > bal) prin = bal; bal -= prin; totalPaid += prin + int; totalInt += int; rows.push([i, m.fmt(prin + int), m.fmt(int), m.fmt(prin), m.fmt(bal)]); }
      return [`Payment: ${m.fmt(pay)} × ${n} (${({ 12: 'monthly', 26: 'every two weeks', 52: 'weekly', 4: 'quarterly', 1: 'yearly' })[k]})`, `Total paid: ${m.fmt(totalPaid)}`, `Total interest: ${m.fmt(totalInt)}`, '',
        'Estimate using the standard annuity formula P × r ÷ (1 − (1 + r)^−n) with r = annual rate ÷ payments per year. Interest is rounded each period and the last payment absorbs rounding. Lenders may differ.',
        ...(p.schedule ? ['', table(rows, ['r', 'r', 'r', 'r', 'r'])] : [])].join('\n'); },
    examples: [{ input: undefined, params: { schedule: false }, check: (o) => o.startsWith('Payment: $1,199.10 × 360 (monthly)') }, { input: undefined, params: { principal: 1000, rate: 0, years: 1 }, check: (o) => o.startsWith('Payment: $83.34 × 12') && o.includes('Total paid: $1,000.00') && /12\s+\$83\.26\s+\$0\.00\s+\$83\.26\s+\$0\.00$/.test(o) }] }),
  education({ id: 'calc.compound-interest', slug: 'compound-interest-calculator', title: 'Compound interest calculator', summary: 'Project savings growth with compound interest and regular contributions, with a year-by-year table.', tags: ['savings', 'investing', 'finance', 'estimate'],
    params: [{ id: 'principal', label: 'Starting amount', kind: 'number', default: 1000, min: 0, max: 1e12 }, { id: 'rate', label: 'Annual interest rate (%)', kind: 'number', default: 5, min: -100, max: 100 },
      { id: 'years', label: 'Years', kind: 'int', default: 10, min: 1, max: 100 }, { id: 'freq', label: 'Compounding', kind: 'enum', default: '1', options: [{ value: '1', label: 'Yearly' }, { value: '4', label: 'Quarterly' }, { value: '12', label: 'Monthly' }, { value: '365', label: 'Daily' }] },
      { id: 'contribution', label: 'Contribution each compounding period', kind: 'number', default: 0, min: 0, max: 1e10 }, CURRENCY],
    run: (_, p) => { const m = money(p.currency); const f = Number(p.freq), r = p.rate / 100 / f; let bal = p.principal, paid = p.principal; const rows = [['Year', 'Contributed', 'Interest', 'Balance']];
      for (let y = 1; y <= p.years; y++) { for (let i = 0; i < f; i++) { bal = bal * (1 + r) + p.contribution; paid += p.contribution; } rows.push([y, m.fmt(m.toMinor(paid)), m.fmt(m.toMinor(bal - paid)), m.fmt(m.toMinor(bal))]); }
      return [`Final balance: ${m.fmt(m.toMinor(bal))}`, `Total contributed: ${m.fmt(m.toMinor(paid))}`, `Interest earned: ${m.fmt(m.toMinor(bal - paid))}`, '', table(rows, ['r', 'r', 'r', 'r']), '',
        'Estimate: a fixed rate, contributions at the end of each period, no taxes or fees, and no rounding until display.'].join('\n'); },
    examples: [{ input: undefined, check: (o) => o.startsWith('Final balance: $1,628.89') }, { input: undefined, params: { freq: '12' }, check: (o) => o.startsWith('Final balance: $1,647.01') }, { input: undefined, params: { principal: 0, rate: 0, years: 2, freq: '12', contribution: 100 }, check: (o) => o.startsWith('Final balance: $2,400.00') }] }),
  education({ id: 'calc.number-stats', slug: 'number-list-statistics', title: 'Number list statistics', summary: 'Get count, sum, mean, median, mode, quartiles, range and sample and population standard deviation for a list of numbers.', tags: ['statistics', 'math', 'data', 'average'], input: 'text',
    run: (s) => { const xs = parseNumberList(s); if (!xs.length) fail('INPUT', 'Enter some numbers separated by spaces, commas or new lines.');
      const n = xs.length, sorted = [...xs].sort((a, b) => a - b), sum = xs.reduce((a, b) => a + b, 0), mean = sum / n;
      const ss = xs.reduce((a, b) => a + (b - mean) ** 2, 0), freq = new Map(); for (const x of xs) freq.set(x, (freq.get(x) || 0) + 1);
      const top = Math.max(...freq.values()), modes = top > 1 ? [...freq].filter(([, c]) => c === top).map(([v]) => v).sort((a, b) => a - b) : [];
      const q1 = quantile(sorted, 0.25), q3 = quantile(sorted, 0.75);
      return [`Count: ${n}`, `Sum: ${num(sum)}`, `Mean: ${num(mean)}`, `Median: ${num(quantile(sorted, 0.5))}`, `Mode: ${modes.length ? modes.slice(0, 20).map(num).join(', ') + ` (appears ${top} times)` : 'none (no value repeats)'}`,
        `Minimum: ${num(sorted[0])}`, `Maximum: ${num(sorted[n - 1])}`, `Range: ${num(sorted[n - 1] - sorted[0])}`, `Q1: ${num(q1)}`, `Q3: ${num(q3)}`, `IQR: ${num(q3 - q1)}`,
        `Sample standard deviation: ${n > 1 ? num(Math.sqrt(ss / (n - 1))) : 'Unknown (needs at least 2 numbers)'}`, `Population standard deviation: ${num(Math.sqrt(ss / n))}`, `Sample variance: ${n > 1 ? num(ss / (n - 1)) : 'Unknown'}`, '',
        'Quartiles use linear interpolation (same as Excel QUARTILE.INC and R type 7).'].join('\n'); },
    examples: [{ input: '2, 4, 4, 4, 5, 5, 7, 9', check: (o) => o.includes('Mean: 5\n') && o.includes('Median: 4.5') && o.includes('Mode: 4 (appears 3 times)') && o.includes('Population standard deviation: 2\n') && o.includes('Sample standard deviation: 2.1380899353') && o.includes('Q1: 4\n') && o.includes('Q3: 5.5') }, { input: '1 2 three', error: 'INPUT' }] }),
  education({ id: 'calc.reading-plan', slug: 'syllabus-reading-planner', title: 'Syllabus reading planner', summary: 'Estimate reading time for a list of chapters or articles from page counts and your pace, and plan it across days.', tags: ['study', 'reading', 'planning', 'students'], input: 'text',
    params: [{ id: 'minutesPerPage', label: 'Your minutes per page', kind: 'number', default: 2, min: 0.1, max: 60 }, { id: 'minutesPerDay', label: 'Reading minutes per day', kind: 'int', default: 60, min: 5, max: 1440 },
      { id: 'start', label: 'Start date (YYYY-MM-DD, optional)', kind: 'string', default: '', maxLength: 10 }],
    run: (s, p) => { const items = [];
      lines(requireText(s)).forEach((raw, i) => { const l = raw.trim(); if (!l) return; const k = l.lastIndexOf(','); const tail = (k < 0 ? l : l.slice(k + 1)).trim();
        const r = /^(?:pp?\.?\s*)?(\d{1,6})(?:\s*[-–]\s*(\d{1,6}))?$/.exec(tail); if (!r) fail('INPUT', `Line ${i + 1}: end the line with a page count or range, e.g. “Chapter 3, 24” or “Chapter 3, 41-64”.`, { line: i + 1 });
        const pages = r[2] ? Number(r[2]) - Number(r[1]) + 1 : Number(r[1]); if (pages < 1) fail('INPUT', `Line ${i + 1}: the page range is backwards.`, { line: i + 1 });
        items.push({ title: k < 0 ? `Reading ${items.length + 1}` : l.slice(0, k).trim() || `Reading ${items.length + 1}`, pages }); });
      if (!items.length) fail('INPUT', 'List one reading per line, ending with its page count.');
      const total = items.reduce((n, x) => n + x.pages, 0), perDay = Math.max(1, Math.floor(p.minutesPerDay / p.minutesPerPage)), start = p.start.trim() ? parseDate(p.start, 'Start date', 'start') : null;
      const plan = []; let day = 1, room = perDay, cur = []; for (const it of items) { let done = 0; while (done < it.pages) { const take = Math.min(room, it.pages - done); cur.push(`${it.title} p.${done + 1}–${done + take}`); done += take; room -= take; if (!room) { plan.push(cur); cur = []; room = perDay; day++; if (plan.length > 3650) fail('LIMIT', 'The plan would take more than 10 years; increase minutes per day.'); } } }
      if (cur.length) plan.push(cur);
      const label = (i) => (start === null ? `Day ${i + 1}` : `Day ${i + 1} (${isoDate(start + i)})`);
      return [...items.map((x) => `${x.title}: ${x.pages} pages ≈ ${dur(x.pages * p.minutesPerPage)}`), '', `Total: ${total} pages ≈ ${dur(total * p.minutesPerPage)}`, `At ${p.minutesPerDay} min/day (${perDay} pages): ${plural(plan.length, 'day')}${start === null ? '' : `, finishing ${isoDate(start + plan.length - 1)}`}`, '',
        ...plan.map((d, i) => `${label(i)}: ${d.join('; ')}`), '', 'Estimate based on the pace you entered; dense or technical pages may take longer.'].join('\n'); },
    examples: [{ input: 'Chapter 1, 20\nArticle: Smith 2020, pp. 41-50', params: { minutesPerPage: 3, minutesPerDay: 45, start: '2026-02-01' }, check: (o) => o.includes('Chapter 1: 20 pages ≈ 1 h 0 min') && o.includes('Article: Smith 2020: 10 pages ≈ 30 min') && o.includes('Total: 30 pages ≈ 1 h 30 min') && o.includes('(15 pages): 2 days, finishing 2026-02-02') && o.includes('Day 2 (2026-02-02): Chapter 1 p.16–20; Article: Smith 2020 p.1–10') },
      { input: 'Chapter without pages', error: 'INPUT' }] }),
  education({ id: 'calc.weighted-grade', slug: 'weighted-grade-calculator', title: 'Weighted grade calculator', summary: 'Combine scores and weights into a weighted average, and see what you need on the remaining work to reach a target.', tags: ['grades', 'students', 'gpa', 'average'], input: 'text',
    params: [{ id: 'target', label: 'Target overall grade (%) — 0 to skip', kind: 'number', default: 0, min: 0, max: 200 }],
    run: (s, p) => { const rows = [];
      lines(requireText(s)).forEach((raw, i) => { const l = raw.trim(); if (!l) return; const parts = l.split(','); if (parts.length < 2) fail('INPUT', `Line ${i + 1}: write “name, score, weight”, e.g. “Midterm, 42/50, 30”.`, { line: i + 1 });
        const wRaw = parts.pop().trim().replace(/%$/, ''), sRaw = parts.pop().trim().replace(/%$/, ''), name = parts.join(',').trim() || `Item ${rows.length + 1}`;
        const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(sRaw); const score = frac ? (Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) * 100 : NaN) : /^\d+(?:\.\d+)?$/.test(sRaw) ? Number(sRaw) : NaN;
        const weight = /^\d+(?:\.\d+)?$/.test(wRaw) ? Number(wRaw) : NaN;
        if (!Number.isFinite(score)) fail('INPUT', `Line ${i + 1}: score must be a percentage like 85 or a fraction like 42/50.`, { line: i + 1 });
        if (!Number.isFinite(weight)) fail('INPUT', `Line ${i + 1}: weight must be a number like 30.`, { line: i + 1 });
        rows.push({ name, score, weight }); });
      if (!rows.length) fail('INPUT', 'Enter one graded item per line: name, score, weight.');
      const W = rows.reduce((n, r) => n + r.weight, 0); if (!W) fail('INPUT', 'At least one weight must be above 0.');
      const pts = rows.reduce((n, r) => n + r.score * r.weight, 0), avg = pts / W;
      const out = [...rows.map((r) => `${r.name}: ${fixed(r.score)}% × weight ${num(r.weight)}`), '', `Weighted average: ${fixed(avg)}%`, `Weights entered: ${num(W)}${W === 100 ? '' : ' (average is taken over the weight entered so far)'}`];
      if (p.target) { const remaining = 100 - W;
        if (remaining <= 0) out.push(`Target ${num(p.target)}%: all 100 weight is used, so the final grade is ${fixed(avg)}%.`);
        else { const need = (p.target * 100 - pts) / remaining; out.push(`To finish at ${num(p.target)}%, you need ${fixed(need)}% on the remaining ${num(remaining)} weight${need > 100 ? ' (above 100%, so not reachable without extra credit)' : need <= 0 ? ' (already secured)' : ''}.`); } }
      return out.join('\n'); },
    examples: [{ input: 'Homework, 90, 20\nMidterm, 42/50, 30', params: { target: 85 }, output: 'Homework: 90% × weight 20\nMidterm: 84% × weight 30\n\nWeighted average: 86.4%\nWeights entered: 50 (average is taken over the weight entered so far)\nTo finish at 85%, you need 83.6% on the remaining 50 weight.' }, { input: 'Quiz, A+, 10', error: 'INPUT' }] }),
  education({ id: 'calc.roman', slug: 'roman-numeral-converter', title: 'Roman numeral converter', summary: 'Convert whole numbers 1–3999 to Roman numerals and standard Roman numerals back to numbers, one per line.', tags: ['roman', 'numbers', 'history'], input: 'text',
    run: (s) => { const out = []; lines(requireText(s)).forEach((raw, i) => { const l = raw.trim(); if (!l) return;
      if (/^\d+$/.test(l)) { const n = Number(l); if (n < 1 || n > 3999) fail('INPUT', `Line ${i + 1}: standard Roman numerals cover 1 to 3999.`, { line: i + 1 }); out.push(`${n} = ${toRoman(n)}`); return; }
      const n = fromRoman(l); if (n === null) fail('INPUT', `Line ${i + 1}: “${l.slice(0, 30)}” is not a standard Roman numeral (for example, use IV rather than IIII).`, { line: i + 1 }); out.push(`${l.toUpperCase()} = ${n}`); });
      if (!out.length) fail('INPUT', 'Enter a number or a Roman numeral.'); return out.join('\n'); },
    examples: [{ input: '2026\nmcmxciv\n4', output: '2026 = MMXXVI\nMCMXCIV = 1994\n4 = IV' }, { input: 'IIII', error: 'INPUT' }] }),
  education({ id: 'calc.number-words', slug: 'number-to-words', title: 'Number to words', summary: 'Spell numbers in English words up to the trillions, or as a currency amount such as “ten dollars and five cents”.', tags: ['numbers', 'cheque', 'writing'], input: 'text',
    params: [{ id: 'mode', label: 'Style', kind: 'enum', default: 'plain', options: [{ value: 'plain', label: 'Plain number' }, { value: 'currency', label: 'Currency amount' }] },
      { id: 'major', label: 'Main unit (singular,plural)', kind: 'string', default: 'dollar,dollars', maxLength: 60 }, { id: 'minor', label: 'Cents unit (singular,plural)', kind: 'string', default: 'cent,cents', maxLength: 60 }],
    run: (s, p) => { const unit = (x, k) => { const [one, many] = x.split(',').map((v) => v.trim()); return k === 1 ? one || many || '' : many || one || ''; };
      const out = []; lines(requireText(s)).forEach((raw, i) => { const l = raw.trim(); if (!l) return; const m = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(l);
        if (!m) fail('INPUT', `Line ${i + 1}: write a number such as 1234.56 or 1,234.`, { line: i + 1 });
        let int = m[2].replace(/,/g, ''), frac = m[3] || '';
        if (p.mode === 'currency') { let cents = Number((frac + '00').slice(0, 2)); if (Number(frac[2] || 0) >= 5) cents++; if (cents === 100) { cents = 0; int = (BigInt(int) + 1n).toString(); }
          const n = BigInt(int); out.push(`${m[1] ? 'minus ' : ''}${intToWords(int)} ${unit(p.major, n === 1n ? 1 : 2)}${cents ? ` and ${intToWords(String(cents))} ${unit(p.minor, cents)}` : ''}`); }
        else out.push(`${m[1] ? 'minus ' : ''}${intToWords(int)}${frac ? ' point ' + [...frac.slice(0, 30)].map((d) => ONES[+d]).join(' ') : ''}`); });
      if (!out.length) fail('INPUT', 'Enter a number.'); return out.join('\n'); },
    examples: [{ input: '1234567.05\n-40\n1000000000001', output: 'one million two hundred thirty-four thousand five hundred sixty-seven point zero five\nminus forty\none trillion one' }, { input: '1,001.999\n1.01', params: { mode: 'currency' }, output: 'one thousand two dollars\none dollar and one cent' }, { input: '1000000000000000', error: 'INPUT' }] }),
  education({ id: 'calc.scientific', slug: 'scientific-notation-converter', title: 'Scientific notation converter', summary: 'Convert numbers to scientific, E and engineering notation and back to plain decimals, exactly, with optional rounding.', tags: ['science', 'math', 'notation'], input: 'text',
    params: [{ id: 'sig', label: 'Significant figures (0 = keep all)', kind: 'int', default: 0, min: 0, max: 50 }],
    run: (s, p) => { const out = []; lines(requireText(s)).forEach((raw, i) => { const l = raw.trim(); if (!l) return; const d0 = parseDecimal(l);
        if (!d0) fail('INPUT', `Line ${i + 1}: write a number like 0.00042, 6.02e23 or 6.02 × 10^23.`, { line: i + 1 });
        const d = roundDigits(d0, p.sig), e = d.digits === '0' ? 0 : d.digits.length - 1 + d.exp, e3 = Math.floor(e / 3) * 3, dec = plainDecimal(d);
        out.push([`Input: ${l.slice(0, 80)}`, `Scientific: ${mantissa(d, 1)} × 10^${e}`, `E notation: ${mantissa(d, 1)}e${e >= 0 ? '+' : ''}${e}`, `Engineering: ${mantissa(d, e - e3 + 1)} × 10^${e3}`, `Decimal: ${dec ?? 'too long to write out'}`].join('\n')); });
      if (!out.length) fail('INPUT', 'Enter a number.'); return out.join('\n\n'); },
    examples: [{ input: '123456\n0.00042\n6.02 × 10^23', params: { sig: 3 }, output: 'Input: 123456\nScientific: 1.23 × 10^5\nE notation: 1.23e+5\nEngineering: 123 × 10^3\nDecimal: 123000\n\nInput: 0.00042\nScientific: 4.2 × 10^-4\nE notation: 4.2e-4\nEngineering: 420 × 10^-6\nDecimal: 0.00042\n\nInput: 6.02 × 10^23\nScientific: 6.02 × 10^23\nE notation: 6.02e+23\nEngineering: 602 × 10^21\nDecimal: 602000000000000000000000' },
      { input: '9.995', params: { sig: 3 }, check: (o) => o.includes('Scientific: 1 × 10^1') && o.includes('Decimal: 10') }, { input: '1.2.3', error: 'INPUT' }] }),
];
