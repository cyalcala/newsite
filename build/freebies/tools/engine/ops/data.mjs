// Structured data: JSON, a safe YAML subset, simple XML, CSV/TSV and tables.
// Every tool is pure, deterministic text -> text. Parsers are hand-written, linear-time and
// bounded; objects built from untrusted keys use null-prototype dictionaries so keys such as
// "__proto__" become plain data and can never reach Object.prototype.
import { defineTool, fail, lines, requireText } from '../core.mjs';

const tj = (spec) => defineTool({ category: 'json', version: 1, permissions: [], deterministic: true, input: 'text', output: 'text', ...spec });
const ts = (spec) => tj({ category: 'spreadsheet', ...spec });

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const dict = () => Object.create(null);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const trunc = (s, n = 60) => { const x = String(s); return x.length > n ? x.slice(0, n) + '…' : x; };
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const NUM = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
const fmtNum = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(12))));
const maxOf = (xs, f, start = 0) => { let m = start; for (const x of xs) { const v = f(x); if (v > m) m = v; } return m; };
export const MAX_DEPTH = 1000;

// ---------------------------------------------------------------------------------------
// JSON

function jsonDepth(s) {
  let d = 0, max = 0, str = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (str) { if (c === 92) i++; else if (c === 34) str = false; }
    else if (c === 34) str = true;
    else if (c === 123 || c === 91) { if (++d > max) max = d; }
    else if (c === 125 || c === 93) d--;
  }
  return max;
}

/** Find the first syntax error in invalid JSON. Returns { line, column, message } (1-based). */
export function locateJsonError(s) {
  const n = s.length;
  let i = 0;
  const stop = (message) => { throw { at: i, message }; };
  const ws = () => { while (i < n && (s[i] === ' ' || s[i] === '\t' || s[i] === '\n' || s[i] === '\r')) i++; };
  const single = () => stop('Strings and keys must use double quotes, not single quotes.');
  function str() {
    i++;
    for (;;) {
      if (i >= n) stop('Unterminated string; add the closing double quote.');
      const c = s.charCodeAt(i);
      if (c === 34) { i++; return; }
      if (c < 32) stop('Strings cannot contain raw line breaks or control characters; write \\n or \\t instead.');
      if (c === 92) {
        const e = s[i + 1];
        if (e === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) stop('Invalid \\u escape; it needs exactly four hex digits.'); i += 6; continue; }
        if (e === undefined || !'"\\/bfnrt'.includes(e)) stop('Invalid escape sequence in a string.');
        i += 2; continue;
      }
      i++;
    }
  }
  function num() {
    const re = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?/y;
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m || m[0] === '' || m[0] === '-') stop('Invalid number.');
    i += m[0].length;
  }
  function value() {
    ws();
    if (i >= n) stop('The input ended too early; a value is missing.');
    const c = s[i];
    if (c === '{') return obj();
    if (c === '[') return arr();
    if (c === '"') return str();
    if (c === '-' || (c >= '0' && c <= '9')) return num();
    for (const w of ['true', 'false', 'null']) if (s.startsWith(w, i)) { i += w.length; return; }
    if (c === "'") single();
    if (c === '}' || c === ']') stop(`Unexpected "${c}"; a value is missing (trailing comma?).`);
    stop(`Unexpected ${JSON.stringify(c)}; expected an object, array, string, number, true, false or null.`);
  }
  function obj() {
    i++; ws();
    if (s[i] === '}') { i++; return; }
    for (;;) {
      ws();
      if (s[i] === '}') stop('Trailing comma before "}" is not allowed in JSON.');
      if (s[i] === "'") single();
      if (s[i] !== '"') stop(i >= n ? 'The input ended before the object was closed with "}".' : 'Expected a property name in double quotes.');
      str(); ws();
      if (s[i] !== ':') stop('Expected ":" after the property name.');
      i++; value(); ws();
      if (s[i] === ',') { i++; continue; }
      if (s[i] === '}') { i++; return; }
      stop(i >= n ? 'The input ended before the object was closed with "}".' : 'Expected "," or "}" after a property value.');
    }
  }
  function arr() {
    i++; ws();
    if (s[i] === ']') { i++; return; }
    for (;;) {
      value(); ws();
      if (s[i] === ',') { i++; ws(); if (s[i] === ']') stop('Trailing comma before "]" is not allowed in JSON.'); continue; }
      if (s[i] === ']') { i++; return; }
      stop(i >= n ? 'The input ended before the array was closed with "]".' : 'Expected "," or "]" after an array item.');
    }
  }
  try {
    value(); ws();
    if (i < n) stop('Unexpected content after the JSON value (a missing comma, or more than one top-level value?).');
    return { line: 1, column: 1, message: 'This text could not be parsed as JSON.' };
  } catch (e) {
    if (!e || typeof e.at !== 'number') throw e;
    let line = 1, last = -1;
    for (let k = 0; k < e.at && k < n; k++) if (s.charCodeAt(k) === 10) { line++; last = k; }
    return { line, column: e.at - last, message: e.message };
  }
}

function cleanJson(text) {
  const s = stripBom(requireText(text));
  if (!s.trim()) fail('INPUT', 'Enter some JSON.');
  if (jsonDepth(s) > MAX_DEPTH) fail('LIMIT', `JSON is nested more than ${MAX_DEPTH} levels deep.`);
  return s;
}

/** Parse JSON, failing with a friendly INPUT error that names the line and column. */
export function parseJson(text) {
  const s = cleanJson(text);
  try { return JSON.parse(s); } catch { /* fall through to a precise message */ }
  const e = locateJsonError(s);
  return fail('INPUT', `Invalid JSON at line ${e.line}, column ${e.column}: ${e.message}`, { line: e.line, column: e.column, reason: e.message });
}

/** Re-indent already validated JSON text token by token (keeps key order, number spelling and escapes). */
function reformatJson(s, indent) {
  const out = [];
  let level = 0;
  const nl = () => (indent ? '\n' + indent.repeat(level) : '');
  const isWs = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r';
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (isWs(c)) { i++; continue; }
    if (c === '"') { let j = i + 1; while (s[j] !== '"') j += s[j] === '\\' ? 2 : 1; out.push(s.slice(i, j + 1)); i = j + 1; continue; }
    if (c === '{' || c === '[') {
      let j = i + 1; while (j < s.length && isWs(s[j])) j++;
      const close = c === '{' ? '}' : ']';
      if (s[j] === close) { out.push(c + close); i = j + 1; continue; }
      level++; out.push(c + nl()); i++; continue;
    }
    if (c === '}' || c === ']') { level--; out.push(nl() + c); i++; continue; }
    if (c === ',') { out.push(',' + nl()); i++; continue; }
    if (c === ':') { out.push(indent ? ': ' : ':'); i++; continue; }
    let j = i; while (j < s.length && !isWs(s[j]) && !',:]}'.includes(s[j])) j++;
    out.push(s.slice(i, j)); i = j;
  }
  return out.join('');
}

function jsonStats(v) {
  const st = { values: 0, objects: 0, arrays: 0, strings: 0, numbers: 0, booleans: 0, nulls: 0, keys: 0, distinct: new Set(), depth: 0, maxArray: 0, maxString: 0 };
  const stack = [[v, 1]];
  while (stack.length) {
    const [x, d] = stack.pop();
    st.values++;
    if (x === null) st.nulls++;
    else if (Array.isArray(x)) { st.arrays++; if (d > st.depth) st.depth = d; if (x.length > st.maxArray) st.maxArray = x.length; for (const y of x) stack.push([y, d + 1]); }
    else if (typeof x === 'object') { st.objects++; if (d > st.depth) st.depth = d; const ks = Object.keys(x); st.keys += ks.length; for (const k of ks) { st.distinct.add(k); stack.push([x[k], d + 1]); } }
    else if (typeof x === 'string') { st.strings++; if (x.length > st.maxString) st.maxString = x.length; }
    else if (typeof x === 'number') st.numbers++;
    else st.booleans++;
  }
  return st;
}
const typeName = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

/** Integer-like keys first (numeric order, as JavaScript enumerates them), then code-unit order. */
const INT_KEY = /^(?:0|[1-9]\d{0,8})$/;
function keyCompare(a, b) {
  const ia = INT_KEY.test(a), ib = INT_KEY.test(b);
  if (ia && ib) return Number(a) - Number(b);
  if (ia !== ib) return ia ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}
function sortKeysDeep(v) {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (!isObj(v)) return v;
  const o = dict();
  for (const k of Object.keys(v).sort(keyCompare)) o[k] = sortKeysDeep(v[k]);
  return o;
}

function flattenInto(v, prefix, sep, out) {
  if (v !== null && typeof v === 'object') {
    const keys = Array.isArray(v) ? v.map((_, j) => String(j)) : Object.keys(v);
    if (!keys.length && prefix !== null) { out.push([prefix, Array.isArray(v) ? [] : {}]); return; }
    for (const k of keys) flattenInto(v[k], prefix === null ? k : prefix + sep + k, sep, out);
  } else out.push([prefix, v]);
}

/** Flatten nested JSON into { "a.b.0": value } (empty containers are kept as leaves). */
export function flattenJson(v, sep = '.') {
  if (v === null || typeof v !== 'object') fail('INPUT', 'Enter a JSON object or array to flatten.');
  const pairs = [];
  flattenInto(v, null, sep, pairs);
  const o = dict();
  for (const [k, x] of pairs) {
    if (hasOwn(o, k)) fail('INPUT', `Two values flatten to the same key "${trunc(k)}"; choose a different separator.`);
    o[k] = x;
  }
  return o;
}

/** Rebuild nesting from dot-path keys. Objects whose keys are exactly 0..n-1 become arrays. */
export function unflattenJson(obj, sep = '.') {
  if (!isObj(obj)) fail('INPUT', 'Enter a flat JSON object such as {"a.b": 1}.');
  const nodes = new WeakSet();
  const root = dict(); nodes.add(root);
  for (const key of Object.keys(obj)) {
    const parts = sep ? key.split(sep) : [key];
    if (parts.length > MAX_DEPTH) fail('LIMIT', `Key "${trunc(key)}" is nested more than ${MAX_DEPTH} levels deep.`);
    let node = root;
    for (let j = 0; j < parts.length - 1; j++) {
      const p = parts[j];
      if (!hasOwn(node, p)) { const child = dict(); nodes.add(child); node[p] = child; }
      else if (!nodes.has(node[p])) fail('INPUT', `"${trunc(parts.slice(0, j + 1).join(sep))}" is both a value and a parent of "${trunc(key)}".`);
      node = node[p];
    }
    const last = parts[parts.length - 1];
    if (hasOwn(node, last)) fail('INPUT', `"${trunc(key)}" conflicts with another key.`);
    node[last] = obj[key];
  }
  const build = (n) => {
    if (!nodes.has(n)) return n;
    const keys = Object.keys(n);
    for (const k of keys) n[k] = build(n[k]);
    if (keys.length && keys.every((k, j) => k === String(j))) return keys.map((k) => n[k]);
    return n;
  };
  return build(root);
}

function parseJsonPath(path) {
  let s = String(path).trim();
  if (s.startsWith('$')) s = s.slice(1);
  const segs = [];
  let j = 0;
  const readName = () => {
    let k = j; while (k < s.length && s[k] !== '.' && s[k] !== '[') k++;
    const name = s.slice(j, k).trim();
    if (!name) fail('PARAM', 'The path has an empty name; write it like a.b[0].c.');
    segs.push(name === '*' ? { any: true, label: '*' } : { key: name, label: name });
    j = k;
  };
  while (j < s.length) {
    if (s[j] === '.') { j++; if (s[j] === '.') fail('PARAM', 'Recursive descent (..) is not supported; write the full path.'); readName(); continue; }
    if (s[j] === '[') {
      const r = s.slice(j);
      let m;
      if ((m = /^\[\s*(-?\d{1,9})\s*\]/.exec(r))) { segs.push({ index: Number(m[1]), label: `[${m[1]}]` }); j += m[0].length; continue; }
      if ((m = /^\[\s*\*\s*\]/.exec(r))) { segs.push({ any: true, label: '[*]' }); j += m[0].length; continue; }
      const q = r.replace(/^\[\s*/, '')[0];
      if (q === '"' || q === "'") {
        let k = r.indexOf(q) + 1, name = '';
        while (k < r.length && r[k] !== q) { if (r[k] === '\\' && k + 1 < r.length) k++; name += r[k]; k++; }
        const close = /^\s*\]/.exec(r.slice(k + 1));
        if (k >= r.length || !close) fail('PARAM', 'Close quoted keys like ["my key"].');
        segs.push({ key: name, label: `[${JSON.stringify(name)}]` }); j += k + 1 + close[0].length; continue;
      }
      fail('PARAM', 'Inside brackets use a number, a quoted key or *, e.g. items[0] or ["my key"].');
    }
    if (j === 0) { readName(); continue; }
    fail('PARAM', 'Separate path parts with "." or brackets, e.g. a.b[0].c.');
  }
  return segs;
}

/** Evaluate a simple dot/bracket path. Returns { values, wildcard }. Never evaluates code. */
export function jsonPathGet(root, path) {
  const segs = parseJsonPath(path);
  let vals = [root];
  const wildcard = segs.some((x) => x.any);
  for (const [n, seg] of segs.entries()) {
    const next = [];
    for (const v of vals) {
      if (seg.any) { if (Array.isArray(v)) next.push(...v); else if (isObj(v)) for (const k of Object.keys(v)) next.push(v[k]); }
      else if (seg.index !== undefined) { if (Array.isArray(v)) { const k = seg.index < 0 ? v.length + seg.index : seg.index; if (k >= 0 && k < v.length) next.push(v[k]); } }
      else if (isObj(v) && hasOwn(v, seg.key)) next.push(v[seg.key]);
      else if (Array.isArray(v) && /^\d+$/.test(seg.key) && Number(seg.key) < v.length) next.push(v[Number(seg.key)]);
    }
    if (!next.length && !wildcard) fail('INPUT', `Nothing found at "${trunc(segs.slice(0, n + 1).map((x) => x.label).join('.').replace(/\.\[/g, '['))}".`);
    vals = next;
  }
  return { values: vals, wildcard };
}

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
function pathJoin(base, k) {
  if (typeof k === 'number') return `${base}[${k}]`;
  if (IDENT.test(k)) return base ? `${base}.${k}` : k;
  return `${base}[${JSON.stringify(k)}]`;
}

/** Structural diff: list of { op: '+'|'-'|'~', path, before?, after? }. */
export function jsonDiff(a, b, limit = 10000) {
  const out = [];
  const walk = (x, y, path) => {
    if (out.length >= limit) return;
    if (isObj(x) && isObj(y)) {
      for (const k of Object.keys(x)) { if (!hasOwn(y, k)) out.push({ op: '-', path: pathJoin(path, k), before: x[k] }); else walk(x[k], y[k], pathJoin(path, k)); }
      for (const k of Object.keys(y)) if (!hasOwn(x, k)) out.push({ op: '+', path: pathJoin(path, k), after: y[k] });
    } else if (Array.isArray(x) && Array.isArray(y)) {
      for (let k = 0; k < Math.max(x.length, y.length); k++) {
        if (k >= x.length) out.push({ op: '+', path: pathJoin(path, k), after: y[k] });
        else if (k >= y.length) out.push({ op: '-', path: pathJoin(path, k), before: x[k] });
        else walk(x[k], y[k], pathJoin(path, k));
      }
    } else if (x !== y && !(x === null && y === null)) {
      if (x !== null && y !== null && typeof x === 'object' && typeof y === 'object' && JSON.stringify(x) === JSON.stringify(y)) return;
      out.push({ op: '~', path, before: x, after: y });
    }
  };
  walk(a, b, '');
  return out;
}

// Type inference shared by JSON → TypeScript and JSON → JSON Schema.
const newT = () => ({ prims: new Set(), obj: null, arrSeen: false, arr: null });
function inferT(v, t = newT()) {
  if (v === null) t.prims.add('null');
  else if (Array.isArray(v)) { t.arrSeen = true; t.arr ??= newT(); for (const x of v) inferT(x, t.arr); }
  else if (typeof v === 'object') {
    t.obj ??= { fields: new Map(), total: 0 };
    t.obj.total++;
    for (const k of Object.keys(v)) { let f = t.obj.fields.get(k); if (!f) { f = { t: newT(), count: 0 }; t.obj.fields.set(k, f); } f.count++; inferT(v[k], f.t); }
  } else if (typeof v === 'number') t.prims.add(Number.isInteger(v) ? 'integer' : 'number');
  else t.prims.add(typeof v);
  return t;
}
const emptyT = (t) => !t || (!t.prims.size && !t.obj && !t.arrSeen);

function schemaOf(t) {
  const variants = [];
  const prims = new Set(t.prims);
  if (prims.has('number')) prims.delete('integer');
  for (const p of ['string', 'number', 'integer', 'boolean', 'null']) if (prims.has(p)) variants.push({ type: p });
  if (t.obj) {
    const properties = dict();
    const required = [];
    for (const [k, f] of t.obj.fields) { properties[k] = schemaOf(f.t); if (f.count === t.obj.total) required.push(k); }
    variants.push({ type: 'object', properties, ...(required.length ? { required } : {}) });
  }
  if (t.arrSeen) variants.push({ type: 'array', ...(emptyT(t.arr) ? {} : { items: schemaOf(t.arr) }) });
  if (!variants.length) return {};
  if (variants.length === 1) return variants[0];
  if (variants.every((x) => Object.keys(x).length === 1)) return { type: variants.map((x) => x.type) };
  return { anyOf: variants };
}

const pascal = (s) => (String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Item').replace(/^(\d)/, '_$1');

/** Generate TypeScript declarations from a sample value. */
export function jsonToTypeScript(value, rootName = 'Root') {
  const used = new Map();
  const queue = [];
  const declare = (hint, obj) => {
    let name = pascal(hint);
    const n = used.get(name) || 0;
    used.set(name, n + 1);
    if (n) name += n + 1;
    queue.push({ name, obj });
    return name;
  };
  const tsType = (t, hint) => {
    const parts = [];
    if (t.prims.has('string')) parts.push('string');
    if (t.prims.has('number') || t.prims.has('integer')) parts.push('number');
    if (t.prims.has('boolean')) parts.push('boolean');
    if (t.obj) parts.push(declare(hint, t.obj));
    if (t.arrSeen) { const inner = emptyT(t.arr) ? 'unknown' : tsType(t.arr, hint + 'Item'); parts.push((inner.includes(' | ') ? `(${inner})` : inner) + '[]'); }
    if (t.prims.has('null')) parts.push('null');
    return parts.length ? parts.join(' | ') : 'unknown';
  };
  const root = inferT(value);
  const out = [];
  const name = pascal(rootName);
  if (root.obj && !root.prims.size && !root.arrSeen) declare(name, root.obj);
  else out.push(`export type ${name} = ${tsType(root, name === 'Root' ? 'RootItem' : name + 'Item')};`);
  for (let q = 0; q < queue.length; q++) {
    const { name: iname, obj } = queue[q];
    const body = [...obj.fields].map(([k, f]) => `  ${IDENT.test(k) ? k : JSON.stringify(k)}${f.count < obj.total ? '?' : ''}: ${tsType(f.t, k)};`);
    out.push(`export interface ${iname} {\n${body.join('\n')}${body.length ? '\n' : ''}}`);
  }
  return out.join('\n\n');
}

// ---------------------------------------------------------------------------------------
// YAML (emit any JSON value; parse a documented safe subset)

const YAML_RESERVED = /^(?:null|~|true|false|yes|no|on|off|y|n|[-+]?\.(?:inf|nan)|<<)$/i;
function yamlQuote(s) { return JSON.stringify(s).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')); }
/** Quote a string when a YAML 1.1 or 1.2 reader could read it as anything but the same string. */
function yamlStr(s, key = false) {
  if (s === '' || /^\s|\s$/.test(s) || YAML_RESERVED.test(s) || /^[-+.]?\d/.test(s) || /^[-?:,[\]{}#&*!|>'"%@`]/.test(s)
    || /: |\s#|:$/.test(s) || /[\p{C}\u2028\u2029]/u.test(s) || (key && /[:#'"]/.test(s))) return yamlQuote(s);
  return s;
}
const yLeaf = (v) => v === null || typeof v !== 'object' || (Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0);
const yScalar = (v) => (v === null ? 'null' : Array.isArray(v) ? '[]' : typeof v === 'object' ? '{}' : typeof v === 'string' ? yamlStr(v) : String(v));
function yamlLines(v, ind, out) {
  if (Array.isArray(v)) {
    for (const item of v) {
      if (yLeaf(item)) out.push(`${ind}- ${yScalar(item)}`);
      else { const start = out.length; yamlLines(item, ind + '  ', out); out[start] = ind + '- ' + out[start].slice(ind.length + 2); }
    }
  } else {
    for (const k of Object.keys(v)) {
      const val = v[k];
      if (yLeaf(val)) out.push(`${ind}${yamlStr(k, true)}: ${yScalar(val)}`);
      else { out.push(`${ind}${yamlStr(k, true)}:`); yamlLines(val, ind + '  ', out); }
    }
  }
  return out;
}
/** Serialise a JSON value as block-style YAML. */
export function toYaml(v) { return yLeaf(v) ? yScalar(v) : yamlLines(v, '', []).join('\n'); }

function quoteEnd(b, p) {
  const q = b[p];
  for (let j = p + 1; j < b.length; j++) {
    if (q === '"' && b[j] === '\\') { j++; continue; }
    if (b[j] === q) { if (q === "'" && b[j + 1] === "'") { j++; continue; } return j + 1; }
  }
  return -1;
}
function stripYamlComment(s) {
  let q = null;
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    if (q) { if (q === '"' && c === '\\') j++; else if (c === q) { if (q === "'" && s[j + 1] === "'") j++; else q = null; } }
    else if ((c === '"' || c === "'") && (j === 0 || /[\s[{,:]/.test(s[j - 1]))) q = c;
    else if (c === '#' && (j === 0 || /\s/.test(s[j - 1]))) return s.slice(0, j).trimEnd();
  }
  return s.trimEnd();
}
function findMapColon(b) {
  if (b[0] === '"' || b[0] === "'") {
    const end = quoteEnd(b, 0);
    if (end < 0) return -1;
    let j = end; while (b[j] === ' ') j++;
    return b[j] === ':' && (j + 1 === b.length || /\s/.test(b[j + 1])) ? j : -1;
  }
  if (b[0] === '[' || b[0] === '{') return -1;
  for (let j = 0; j < b.length; j++) {
    const c = b[j];
    if (c === '#' && j > 0 && /\s/.test(b[j - 1])) return -1;
    if (c === ':' && (j + 1 === b.length || b[j + 1] === ' ' || b[j + 1] === '\t')) return j;
  }
  return -1;
}
const isSeqItem = (b) => b === '-' || b.startsWith('- ') || b.startsWith('-\t');
const YAML_ESC = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\x0b', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029' };

/**
 * Parse the safe YAML subset documented in the yaml-to-json tool: block maps and lists, plain,
 * single- and double-quoted scalars (one line each), | and > block scalars, single-line flow
 * [..]/{..}, comments, YAML 1.2 core-schema scalars. Anchors, aliases, tags, directives,
 * complex keys and multiple documents fail with UNSUPPORTED.
 */
export function parseYaml(text) {
  const L = stripBom(requireText(text)).split(/\r\n|\n|\r/);
  let i = 0, depth = 0;
  const err = (k, msg, code = 'INPUT') => fail(code, `Line ${k + 1}: ${msg}`, { line: k + 1 });
  const info = (k) => { const raw = L[k]; const m = /^ */.exec(raw)[0].length; return { indent: m, body: raw.slice(m) }; };
  const skip = () => {
    while (i < L.length) {
      const t = L[i].trim();
      if (!t || t.startsWith('#')) { i++; continue; }
      if (L[i].replace(/^ */, '')[0] === '\t') err(i, 'Tabs cannot be used for indentation; use spaces.');
      return info(i);
    }
    return null;
  };
  // Document markers and directives.
  let seenContent = false;
  for (let k = 0; k < L.length; k++) {
    const raw = L[k];
    const t = raw.trim();
    if (!t || t.startsWith('#')) continue;
    if (raw.startsWith('%')) err(k, 'YAML directives (%YAML, %TAG) are not supported.', 'UNSUPPORTED');
    if (/^---(?:\s|$)/.test(raw)) {
      if (seenContent) err(k, 'Multiple YAML documents are not supported; convert one document at a time.', 'UNSUPPORTED');
      if (stripYamlComment(raw.slice(3)).trim()) err(k, 'Put the document content on the line after "---".', 'UNSUPPORTED');
      L[k] = ''; seenContent = true; continue;
    }
    if (/^\.\.\.(?:\s|$)/.test(raw)) {
      for (let r = k + 1; r < L.length; r++) { const x = L[r].trim(); if (x && !x.startsWith('#')) err(r, 'Multiple YAML documents are not supported; convert one document at a time.', 'UNSUPPORTED'); }
      L.length = k; break;
    }
    seenContent = true;
  }
  const resolvePlain = (s, k) => {
    if (s === '' || /^(?:null|Null|NULL|~)$/.test(s)) return null;
    if (/^(?:true|True|TRUE)$/.test(s)) return true;
    if (/^(?:false|False|FALSE)$/.test(s)) return false;
    if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s.slice(2), 16);
    if (/^0o[0-7]+$/.test(s)) return parseInt(s.slice(2), 8);
    if (/^[-+]?(?:\.\d+|\d+(?:\.\d*)?)(?:[eE][-+]?\d+)?$/.test(s)) return Number(s);
    if (/^[-+]?\.(?:inf|Inf|INF)$|^\.(?:nan|NaN|NAN)$/.test(s)) err(k, 'JSON cannot represent infinity or NaN.', 'UNSUPPORTED');
    const c0 = s[0];
    if (c0 === '&' || c0 === '*' || c0 === '!') err(k, 'Anchors, aliases and tags are not supported.', 'UNSUPPORTED');
    return s;
  };
  const quoted = (t, p, k) => {
    const q = t[p];
    let out = '';
    for (let j = p + 1; j < t.length; j++) {
      const c = t[j];
      if (q === "'") {
        if (c === "'") { if (t[j + 1] === "'") { out += "'"; j++; continue; } return [out, j + 1]; }
        out += c; continue;
      }
      if (c === '"') return [out, j + 1];
      if (c !== '\\') { out += c; continue; }
      const e = t[++j];
      if (e in YAML_ESC) { out += YAML_ESC[e]; continue; }
      const len = e === 'x' ? 2 : e === 'u' ? 4 : e === 'U' ? 8 : 0;
      const hex = t.slice(j + 1, j + 1 + len);
      if (!len || hex.length !== len || !/^[0-9a-fA-F]+$/.test(hex)) err(k, 'Invalid escape sequence in a double-quoted string.');
      const cp = parseInt(hex, 16);
      if (e === 'U' && cp > 0x10ffff) err(k, 'Invalid \\U escape.');
      out += e === 'U' ? String.fromCodePoint(cp) : String.fromCharCode(cp);
      j += len;
    }
    return err(k, 'Unterminated quoted string. Multi-line quoted strings are not supported; keep each string on one line or use a | block.');
  };
  const flowItem = (t, p, k, d, asKey) => {
    const c = t[p];
    if (c === '[' || c === '{') { if (asKey) err(k, 'Collections as keys are not supported.', 'UNSUPPORTED'); return flow(t, p, k, d + 1); }
    if (c === '"' || c === "'") return quoted(t, p, k);
    let j = p;
    while (j < t.length && !',[]{}'.includes(t[j]) && !(t[j] === ':' && (j + 1 >= t.length || ' ,]}'.includes(t[j + 1])))) j++;
    const raw = t.slice(p, j).trim();
    return [asKey ? (resolvePlain(raw, k), raw) : resolvePlain(raw, k), j];
  };
  const flow = (t, p, k, d) => {
    if (d > MAX_DEPTH) err(k, 'Flow collection is nested too deeply.', 'LIMIT');
    const ws = () => { while (t[p] === ' ' || t[p] === '\t') p++; };
    const open = t[p], close = open === '[' ? ']' : '}';
    const out = open === '[' ? [] : dict();
    p++; ws();
    if (t[p] === close) return [out, p + 1];
    for (;;) {
      ws();
      if (p >= t.length) err(k, 'Flow collections ([..] or {..}) must open and close on the same line.', 'UNSUPPORTED');
      let val;
      [val, p] = flowItem(t, p, k, d, open === '{');
      ws();
      if (open === '{') {
        const key = val;
        val = null;
        if (t[p] === ':') { p++; ws(); if (t[p] !== ',' && t[p] !== '}') [val, p] = flowItem(t, p, k, d, false); ws(); }
        if (hasOwn(out, key)) err(k, `Duplicate key "${trunc(key)}".`);
        out[key] = val;
      } else out.push(val);
      if (t[p] === ',') { p++; ws(); if (t[p] === close) return [out, p + 1]; continue; }
      if (t[p] === close) return [out, p + 1];
      if (p >= t.length) err(k, 'Flow collections ([..] or {..}) must open and close on the same line.', 'UNSUPPORTED');
      err(k, `Expected "," or "${close}" in a flow collection.`);
    }
  };
  const blockScalar = (t, k, parent) => {
    const m = /^([|>])([-+]?)\s*(?:#.*)?$/.exec(t);
    if (!m) err(k, 'Only |, |-, |+, >, >- and >+ block scalars are supported (no explicit indentation digit).', 'UNSUPPORTED');
    i = k + 1;
    const body = [];
    let ind = -1;
    while (i < L.length) {
      const raw = L[i];
      if (!raw.trim()) { body.push(''); i++; continue; }
      const li = /^ */.exec(raw)[0].length;
      if (ind < 0) { if (li <= parent) break; ind = li; }
      if (li < ind) break;
      body.push(raw.slice(ind)); i++;
    }
    let end = body.length;
    while (end > 0 && body[end - 1] === '') end--;
    const content = body.slice(0, end), trailing = body.length - end;
    if (!content.length) return m[2] === '+' ? '\n'.repeat(trailing) : '';
    let text;
    if (m[1] === '|') text = content.join('\n');
    else {
      text = content[0];
      let blanks = 0;
      for (let j = 1; j < content.length; j++) {
        const l = content[j];
        if (l === '') { blanks++; continue; }
        const literal = /^\s/.test(l) || /^\s/.test(content[j - 1 - blanks]);
        text += blanks ? '\n'.repeat(blanks) : literal ? '\n' : ' ';
        text += l; blanks = 0;
      }
    }
    return m[2] === '-' ? text : m[2] === '+' ? text + '\n'.repeat(trailing + 1) : text + '\n';
  };
  const inlineValue = (text, k, parent) => {
    const t = text.trim();
    const c0 = t[0];
    if (c0 === '&' || c0 === '*' || c0 === '!') err(k, 'Anchors, aliases and tags are not supported.', 'UNSUPPORTED');
    if (c0 === '|' || c0 === '>') return blockScalar(t, k, parent);
    i = k + 1;
    if (c0 === '"' || c0 === "'" || c0 === '[' || c0 === '{') {
      const [v, end] = c0 === '[' || c0 === '{' ? flow(t, 0, k, depth) : quoted(t, 0, k);
      if (stripYamlComment(t.slice(end)).trim()) err(k, 'Unexpected text after the value.');
      return v;
    }
    const plain = stripYamlComment(t).trim();
    if (findMapColon(plain) >= 0) err(k, 'A value cannot contain ": " unless it is quoted.');
    return resolvePlain(plain, k);
  };
  const parseKey = (raw, k) => {
    const t = raw.trim();
    if (!t) err(k, 'A key is missing before ":".');
    if (t[0] === '"' || t[0] === "'") { const [v, end] = quoted(t, 0, k); if (t.slice(end).trim()) err(k, 'Unexpected text after a quoted key.'); return v; }
    if (/^\?(?:\s|$)/.test(t)) err(k, 'Complex keys ("? ") are not supported.', 'UNSUPPORTED');
    if ('&*!'.includes(t[0])) err(k, 'Anchors, aliases and tags are not supported.', 'UNSUPPORTED');
    if (t[0] === '[' || t[0] === '{') err(k, 'Collections as keys are not supported.', 'UNSUPPORTED');
    return t;
  };
  let parseAt;
  const parseSeq = (n) => {
    const arr = [];
    for (;;) {
      const ln = skip();
      if (!ln || ln.indent < n) break;
      if (ln.indent > n) err(i, 'Unexpected indentation; check that list items line up.');
      if (!isSeqItem(ln.body)) break;
      const after = ln.body.slice(1);
      const rest = after.trimStart();
      const col = n + 1 + (after.length - rest.length);
      if (!stripYamlComment(rest)) { i++; const nx = skip(); arr.push(nx && nx.indent > n ? parseAt(nx.indent) : null); continue; }
      if (isSeqItem(rest) || findMapColon(rest) >= 0) { L[i] = ' '.repeat(col) + rest; arr.push(parseAt(col)); continue; }
      arr.push(inlineValue(rest, i, n));
    }
    return arr;
  };
  const parseMap = (n) => {
    const obj = dict();
    for (;;) {
      const ln = skip();
      if (!ln || ln.indent < n) break;
      if (ln.indent > n) err(i, 'Unexpected indentation; check that keys line up.');
      if (isSeqItem(ln.body)) err(i, 'A list item cannot appear here; indent it under a key.');
      const k = i;
      const c = findMapColon(ln.body);
      if (c < 0) err(k, 'Expected "key: value".');
      const key = parseKey(ln.body.slice(0, c), k);
      if (hasOwn(obj, key)) err(k, `Duplicate key "${trunc(key)}".`);
      const restRaw = ln.body.slice(c + 1);
      let v;
      if (!stripYamlComment(restRaw).trim()) {
        i++;
        const nx = skip();
        if (nx && nx.indent > n) v = parseAt(nx.indent);
        else if (nx && nx.indent === n && isSeqItem(nx.body)) v = parseSeq(n);
        else v = null;
      } else v = inlineValue(restRaw, k, n);
      obj[key] = v;
    }
    return obj;
  };
  parseAt = (n) => {
    if (++depth > MAX_DEPTH) err(i, `YAML is nested more than ${MAX_DEPTH} levels deep.`, 'LIMIT');
    const { body } = info(i);
    let v;
    if (isSeqItem(body)) v = parseSeq(n);
    else if (findMapColon(body) >= 0) v = parseMap(n);
    else {
      const block = body[0] === '|' || body[0] === '>';
      v = inlineValue(body, i, n - 1);
      const nx = block ? null : skip();
      if (nx && nx.indent >= n) err(i, 'Multi-line plain values are not supported; quote the value on one line or use a | block.', 'UNSUPPORTED');
    }
    depth--;
    return v;
  };
  const first = skip();
  if (!first) return null;
  const v = parseAt(first.indent);
  if (skip()) err(i, 'Unexpected content; check the indentation.');
  return v;
}

// ---------------------------------------------------------------------------------------
// XML (simple documents only; no DTD, no custom entities)

const XML_ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
function xmlDecode(s, lineOf) {
  if (!s.includes('&')) return s;
  let out = '';
  let j = 0;
  for (;;) {
    const a = s.indexOf('&', j);
    if (a < 0) return out + s.slice(j);
    out += s.slice(j, a);
    const b = s.indexOf(';', a);
    const name = b < 0 || b - a > 12 ? null : s.slice(a + 1, b);
    if (name === null) fail('INPUT', `Line ${lineOf(a)}: a bare "&" must be written as &amp;.`);
    if (hasOwn(XML_ENT, name)) out += XML_ENT[name];
    else if (/^#(?:\d{1,7}|x[0-9a-fA-F]{1,6})$/.test(name)) {
      const cp = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      if (cp < 1 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) fail('INPUT', `Line ${lineOf(a)}: invalid character reference &${name};.`);
      out += String.fromCodePoint(cp);
    } else fail('UNSUPPORTED', `Line ${lineOf(a)}: entity &${trunc(name, 12)}; is not supported; only &lt; &gt; &amp; &quot; &apos; and numeric references are.`);
    j = b + 1;
  }
}
const XML_NAME = /[A-Za-z_:\u00c0-\uffff][\w.:\-\u00b7\u00c0-\uffff]*/y;

/** Parse a simple XML document into { name, attrs: [[k, v]], children: [], text }. */
export function parseXml(text) {
  const s = stripBom(requireText(text));
  const n = s.length;
  const lineOf = (pos) => { let l = 1; for (let k = 0; k < pos && k < n; k++) if (s.charCodeAt(k) === 10) l++; return l; };
  const bad = (pos, msg) => fail('INPUT', `Line ${lineOf(pos)}: ${msg}`, { line: lineOf(pos) });
  const stack = [];
  let root = null;
  let i = 0;
  const readName = (p) => { XML_NAME.lastIndex = p; const m = XML_NAME.exec(s); return m ? m[0] : null; };
  while (i < n) {
    if (s[i] !== '<') {
      let j = s.indexOf('<', i); if (j < 0) j = n;
      const txt = s.slice(i, j);
      if (stack.length) stack[stack.length - 1].text += xmlDecode(txt, lineOf);
      else if (txt.trim()) bad(i, 'Text must be inside the root element.');
      i = j; continue;
    }
    if (s.startsWith('<?', i)) { const e = s.indexOf('?>', i + 2); if (e < 0) bad(i, 'Unclosed processing instruction "<?".'); i = e + 2; continue; }
    if (s.startsWith('<!--', i)) { const e = s.indexOf('-->', i + 4); if (e < 0) bad(i, 'Unclosed comment "<!--".'); i = e + 3; continue; }
    if (s.startsWith('<![CDATA[', i)) {
      const e = s.indexOf(']]>', i + 9); if (e < 0) bad(i, 'Unclosed CDATA section.');
      if (!stack.length) bad(i, 'CDATA must be inside the root element.');
      stack[stack.length - 1].text += s.slice(i + 9, e); i = e + 3; continue;
    }
    if (s.slice(i, i + 9).toUpperCase() === '<!DOCTYPE') fail('UNSUPPORTED', `Line ${lineOf(i)}: DOCTYPE declarations (and the custom entities they define) are not supported, for safety. Remove the DOCTYPE and try again.`);
    if (s[i + 1] === '!') bad(i, 'Unsupported markup declaration.');
    if (s[i + 1] === '/') {
      const name = readName(i + 2);
      if (!name) bad(i, 'Invalid closing tag.');
      let j = i + 2 + name.length; while (/\s/.test(s[j] || '')) j++;
      if (s[j] !== '>') bad(i, `Closing tag </${trunc(name, 30)}> is missing ">".`);
      const top = stack.pop();
      if (!top) bad(i, `Unexpected closing tag </${trunc(name, 30)}>.`);
      if (top.name !== name) bad(i, `Closing tag </${trunc(name, 30)}> does not match <${trunc(top.name, 30)}>.`);
      if (stack.length) stack[stack.length - 1].children.push(top); else root = top;
      i = j + 1; continue;
    }
    const name = readName(i + 1);
    if (!name) bad(i, 'Invalid tag; a bare "<" must be written as &lt;.');
    if (root || (!stack.length && root)) bad(i, 'Only one root element is allowed.');
    const node = { name, attrs: [], children: [], text: '' };
    let j = i + 1 + name.length;
    let selfClose = false;
    for (;;) {
      const ws0 = j; while (/\s/.test(s[j] || '')) j++;
      if (j >= n) bad(i, `Tag <${trunc(name, 30)}> is not closed with ">".`);
      if (s[j] === '>') { j++; break; }
      if (s[j] === '/' && s[j + 1] === '>') { j += 2; selfClose = true; break; }
      if (j === ws0) bad(j, 'Attributes must be separated by spaces.');
      const an = readName(j);
      if (!an) bad(j, 'Invalid attribute name.');
      j += an.length; while (/\s/.test(s[j] || '')) j++;
      if (s[j] !== '=') bad(j, `Attribute ${trunc(an, 30)} needs ="value".`);
      j++; while (/\s/.test(s[j] || '')) j++;
      const q = s[j];
      if (q !== '"' && q !== "'") bad(j, `Attribute ${trunc(an, 30)} value must be quoted.`);
      const e = s.indexOf(q, j + 1);
      if (e < 0) bad(j, 'Unclosed attribute value.');
      const raw = s.slice(j + 1, e);
      if (raw.includes('<')) bad(j, 'Attribute values cannot contain "<".');
      if (node.attrs.some(([k]) => k === an)) bad(j, `Duplicate attribute ${trunc(an, 30)}.`);
      node.attrs.push([an, xmlDecode(raw, lineOf)]);
      j = e + 1;
    }
    if (selfClose) { if (stack.length) stack[stack.length - 1].children.push(node); else root = node; }
    else { if (stack.length >= MAX_DEPTH) fail('LIMIT', `XML is nested more than ${MAX_DEPTH} levels deep.`); stack.push(node); }
    i = j;
  }
  if (stack.length) fail('INPUT', `Element <${trunc(stack[stack.length - 1].name, 30)}> is never closed.`);
  if (!root) fail('INPUT', 'No XML element found.');
  return root;
}

/** XML node -> JSON value: attributes as "@name", text as "#text", repeated children as arrays. */
function xmlNodeToJson(node) {
  const text = node.text.trim();
  if (!node.attrs.length && !node.children.length) return text;
  const o = dict();
  for (const [k, v] of node.attrs) o['@' + k] = v;
  const counts = new Map();
  for (const c of node.children) counts.set(c.name, (counts.get(c.name) || 0) + 1);
  for (const c of node.children) {
    const v = xmlNodeToJson(c);
    if (counts.get(c.name) > 1) { if (!hasOwn(o, c.name)) o[c.name] = []; o[c.name].push(v); } else o[c.name] = v;
  }
  if (text) o['#text'] = text;
  return o;
}
export function xmlToJson(text) { const root = parseXml(text); const o = dict(); o[root.name] = xmlNodeToJson(root); return o; }

const xmlName = (k) => { let s = String(k).replace(/[^\w.\-\u00b7\u00c0-\uffff]/g, '_'); if (!/^[A-Za-z_\u00c0-\uffff]/.test(s)) s = '_' + s; return s; };
const xmlText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xmlAttr = (s) => xmlText(s).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;').replace(/\t/g, '&#9;');
function xmlEmit(name, v, ind, out) {
  const tag = xmlName(name);
  if (Array.isArray(v)) { for (const x of v) { if (Array.isArray(x)) xmlEmit(tag, { item: x }, ind, out); else xmlEmit(tag, x, ind, out); } return; }
  if (v === null || (isObj(v) && !Object.keys(v).length)) { out.push(`${ind}<${tag}/>`); return; }
  if (!isObj(v)) { out.push(`${ind}<${tag}>${xmlText(v)}</${tag}>`); return; }
  let attrs = '';
  let text = null;
  const kids = [];
  for (const k of Object.keys(v)) {
    const x = v[k];
    if (k.startsWith('@') && k.length > 1 && (x === null || typeof x !== 'object')) attrs += ` ${xmlName(k.slice(1))}="${xmlAttr(x ?? '')}"`;
    else if (k === '#text' && (x === null || typeof x !== 'object')) text = x ?? '';
    else kids.push(k);
  }
  if (!kids.length) { out.push(text === null ? `${ind}<${tag}${attrs}/>` : `${ind}<${tag}${attrs}>${xmlText(text)}</${tag}>`); return; }
  out.push(`${ind}<${tag}${attrs}>`);
  if (text !== null) out.push(ind + '  ' + xmlText(text));
  for (const k of kids) xmlEmit(k, v[k], ind + '  ', out);
  out.push(`${ind}</${tag}>`);
}
export function jsonToXml(value, rootName = 'root') {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>'];
  const keys = isObj(value) ? Object.keys(value) : [];
  if (keys.length === 1 && !Array.isArray(value[keys[0]]) && !keys[0].startsWith('@') && keys[0] !== '#text') xmlEmit(keys[0], value[keys[0]], '', out);
  else if (Array.isArray(value)) xmlEmit(rootName, { item: value }, '', out);
  else xmlEmit(rootName, value, '', out);
  return out.join('\n');
}

// ---------------------------------------------------------------------------------------
// CSV

const DELIM_CANDIDATES = [',', ';', '\t', '|'];
/** Guess the delimiter from the first lines (outside quotes); defaults to comma. */
export function detectDelimiter(text) {
  const s = stripBom(String(text)).slice(0, 65536);
  const counts = DELIM_CANDIDATES.map(() => []);
  let cur = DELIM_CANDIDATES.map(() => 0), q = false;
  for (let j = 0; j < s.length && counts[0].length < 20; j++) {
    const c = s[j];
    if (c === '"') q = !q;
    else if (!q && (c === '\n' || c === '\r')) { if (c === '\r' && s[j + 1] === '\n') j++; cur.forEach((v, k) => counts[k].push(v)); cur = cur.map(() => 0); }
    else if (!q) { const k = DELIM_CANDIDATES.indexOf(c); if (k >= 0) cur[k]++; }
  }
  if (cur.some((v) => v > 0) || !counts[0].length) cur.forEach((v, k) => counts[k].push(v));
  let best = ',', bestScore = 0;
  DELIM_CANDIDATES.forEach((d, k) => {
    const xs = counts[k];
    if (!xs.length || xs[0] === 0) return;
    const consistent = xs.filter((x) => x === xs[0]).length / xs.length;
    const score = consistent * 1000 + Math.min(xs[0], 999);
    if (score > bestScore) { bestScore = score; best = d; }
  });
  return best;
}

/**
 * RFC 4180 CSV parser: quoted fields, "" escapes, CRLF/LF/CR, embedded newlines, BOM strip.
 * delimiter: a single character or 'auto'. Returns string[][]; a trailing newline adds no row.
 */
export function parseCsv(text, { delimiter = 'auto', maxRows = 1_000_000, maxCols = 10_000 } = {}) {
  const s = stripBom(requireText(text));
  const d = delimiter === 'auto' ? detectDelimiter(s) : delimiter;
  if (typeof d !== 'string' || d.length !== 1 || d === '"' || d === '\n' || d === '\r') fail('PARAM', 'The delimiter must be one character other than a quote or a line break.');
  const rows = [];
  const n = s.length;
  let row = [], field = '', atStart = true, i = 0, line = 1;
  const pushField = () => { if (row.length >= maxCols) fail('LIMIT', `A row has more than ${maxCols} columns.`); row.push(field); field = ''; };
  const endRow = () => { if (rows.length >= maxRows) fail('LIMIT', `The data has more than ${maxRows} rows.`); rows.push(row); row = []; };
  while (i < n) {
    const c = s[i];
    if (atStart && c === '"') {
      const startLine = line;
      let buf = '';
      i++;
      for (;;) {
        const q = s.indexOf('"', i);
        if (q < 0) fail('INPUT', `Unterminated quoted field starting on line ${startLine}. Add the closing double quote.`, { line: startLine });
        const chunk = s.slice(i, q);
        for (let k = 0; k < chunk.length; k++) { const ch = chunk.charCodeAt(k); if (ch === 10 || (ch === 13 && chunk.charCodeAt(k + 1) !== 10)) line++; }
        buf += chunk;
        if (s[q + 1] === '"') { buf += '"'; i = q + 2; continue; }
        i = q + 1; break;
      }
      field = buf; atStart = false; continue;
    }
    if (c === d) { pushField(); atStart = true; i++; continue; }
    if (c === '\n' || c === '\r') { pushField(); endRow(); i += c === '\r' && s[i + 1] === '\n' ? 2 : 1; line++; atStart = true; continue; }
    let j = i;
    while (j < n && s[j] !== d && s[j] !== '\n' && s[j] !== '\r') j++;
    field += s.slice(i, j); atStart = false; i = j;
  }
  if (!atStart || row.length) { pushField(); endRow(); }
  return rows;
}

/** Serialise rows as CSV, quoting only fields that contain the delimiter, a quote or a line break. */
export function toCsv(rows, { delimiter = ',', eol = '\n' } = {}) {
  const d = delimiter;
  const cell = (x) => { const v = x == null ? '' : String(x); return v.includes(d) || v.includes('"') || v.includes('\n') || v.includes('\r') ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return rows.map((r) => (r.length === 1 && (r[0] == null || r[0] === '') ? '""' : r.map(cell).join(d))).join(eol);
}

const DELIMS = { comma: ',', semicolon: ';', tab: '\t', pipe: '|' };
const DELIM_OPTS = [{ value: 'comma', label: 'Comma (,)' }, { value: 'semicolon', label: 'Semicolon (;)' }, { value: 'tab', label: 'Tab' }, { value: 'pipe', label: 'Pipe (|)' }];
const DELIM_IN = { id: 'delimiter', label: 'Input delimiter', kind: 'enum', default: 'auto', options: [{ value: 'auto', label: 'Detect automatically' }, ...DELIM_OPTS] };
const delimOut = (def = 'comma') => ({ id: 'outDelimiter', label: 'Output delimiter', kind: 'enum', default: def, options: DELIM_OPTS });
const HEADER = { id: 'header', label: 'First row is a header', kind: 'bool', default: true };
const INFER = { id: 'infer', label: 'Convert numbers and true/false', kind: 'bool', default: false };

function readCsv(s, delimiter = 'auto', what = 'CSV data') {
  const text = stripBom(requireText(s));
  if (!text.trim()) fail('INPUT', `Paste some ${what}.`);
  const d = delimiter && delimiter !== 'auto' ? DELIMS[delimiter] : detectDelimiter(text);
  return { rows: parseCsv(text, { delimiter: d }), d };
}
function rect(rows) {
  const w = maxOf(rows, (r) => r.length, 1);
  return rows.map((r) => (r.length === w ? r : [...r, ...Array(w - r.length).fill('')]));
}
function table(s, p) {
  const { rows, d } = readCsv(s, p.delimiter);
  const r = rect(rows);
  const header = p.header !== false;
  return { d, head: header ? r[0] : null, body: header ? r.slice(1) : r, width: r[0].length };
}
const emit = (t, body, head = t.head, d = t.d) => toCsv(head ? [head, ...body] : body, { delimiter: d });

function colIndex(head, ref, width, label = 'Column') {
  const r = String(ref).trim();
  if (!r) fail('PARAM', `${label} is required.`);
  if (head) {
    let k = head.indexOf(r);
    if (k < 0) { const low = r.toLowerCase(); k = head.findIndex((h) => h.trim().toLowerCase() === low); }
    if (k >= 0) return k;
  }
  if (/^\d+$/.test(r)) { const k = Number(r) - 1; if (k >= 0 && k < width) return k; fail('PARAM', `${label} ${r} is out of range; the table has ${width} column${width === 1 ? '' : 's'}.`); }
  return fail('PARAM', `No column named "${trunc(r)}". Use a header name or a 1-based column number.`);
}
function colList(head, spec, width) {
  const refs = (parseCsv(String(spec), { delimiter: ',' })[0] || []).map((x) => x.trim()).filter(Boolean);
  if (!refs.length) fail('PARAM', 'List at least one column, e.g. name, email or 1, 3.');
  return refs.map((r) => colIndex(head, r, width));
}
function uniqueHeaders(head) {
  const seen = new Map();
  return head.map((h, j) => {
    let k = h.trim() || `column_${j + 1}`;
    const base = k;
    let n = seen.get(base) || 0;
    while (seen.has(k)) k = `${base}_${++n + 1}`;
    seen.set(base, n); seen.set(k, 0);
    return k;
  });
}
function inferCell(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(v)) { const n = Number(v); if (Number.isFinite(n) && (!/^-?\d+$/.test(v) || Number.isSafeInteger(n))) return n; }
  return v;
}
function csvObjects(t, infer) {
  const keys = uniqueHeaders(t.head);
  return t.body.map((r) => { const o = dict(); keys.forEach((k, j) => { o[k] = infer ? inferCell(r[j]) : r[j]; }); return o; });
}
function jsonRecords(v) {
  const list = Array.isArray(v) ? v : [v];
  if (!list.length) fail('INPUT', 'The JSON array is empty.');
  return list;
}
function recordToPairs(x, flatten) {
  if (!isObj(x)) return [['value', x]];
  if (!flatten) return Object.keys(x).map((k) => [k, x[k]]);
  const pairs = [];
  for (const k of Object.keys(x)) { const v = x[k]; if (v !== null && typeof v === 'object') flattenInto(v, k, '.', pairs); else pairs.push([k, v]); }
  return pairs;
}
const cellText = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

function mdTable(head, body, align) {
  const esc = (c) => c.replace(/\|/g, '\\|').replace(/\r\n|\n|\r/g, '<br>');
  const all = [head, ...body].map((r) => r.map(esc));
  const len = (c) => [...c].length;
  const w = head.map((_, j) => maxOf(all, (r) => len(r[j]), 3));
  const sep = w.map((n) => (align === 'left' ? ':' + '-'.repeat(n - 1) : align === 'right' ? '-'.repeat(n - 1) + ':' : align === 'center' ? ':' + '-'.repeat(n - 2) + ':' : '-'.repeat(n)));
  const row = (r) => '| ' + r.map((c, j) => c + ' '.repeat(w[j] - len(c))).join(' | ') + ' |';
  return [row(all[0]), '| ' + sep.join(' | ') + ' |', ...all.slice(1).map(row)].join('\n');
}
function splitMdRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let j = 0; j < s.length; j++) {
    if (s[j] === '\\' && s[j + 1] === '|') { cur += '|'; j++; }
    else if (s[j] === '|') { cells.push(cur.trim()); cur = ''; }
    else cur += s[j];
  }
  cells.push(cur.trim());
  return cells.map((c) => c.replace(/<br\s*\/?>/gi, '\n'));
}
const MD_SEP = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

const HTML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeHtml(s) {
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[A-Za-z]{2,8});/g, (m, e) => {
    if (e[0] !== '#') return hasOwn(HTML_ENT, e.toLowerCase()) ? HTML_ENT[e.toLowerCase()] : m;
    const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : m;
  });
}
/** Extract all <table> elements from simple HTML as rows of cell text (colspan expands with blanks). */
export function htmlTables(html) {
  const s = String(html);
  const low = s.toLowerCase();
  const tables = [];
  const stack = [];
  const cleanCell = (c) => decodeHtml(c.replace(/[ \t\r\n\f]+/g, ' ')).replace(/ ?\u0000 ?/g, '\n').trim();
  const finishCell = (t) => { if (t.cell === null) return; t.row.push(cleanCell(t.cell)); for (let k = 1; k < t.span; k++) t.row.push(''); t.cell = null; };
  const finishRow = (t) => { finishCell(t); if (t.row && t.row.length) t.rows.push(t.row); t.row = null; };
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    const end = lt < 0 ? s.length : lt;
    const top = stack[stack.length - 1];
    if (end > i && top && top.cell !== null) top.cell += s.slice(i, end);
    if (lt < 0) break;
    if (low.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt + 4); i = e < 0 ? s.length : e + 3; continue; }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)/.exec(s.slice(lt, lt + 64));
    if (!m) { if (s[lt + 1] === '!' || s[lt + 1] === '?') { const e = s.indexOf('>', lt); i = e < 0 ? s.length : e + 1; continue; } if (top && top.cell !== null) top.cell += '<'; i = lt + 1; continue; }
    let j = lt + m[0].length, q = null;
    for (; j < s.length; j++) { const c = s[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '>') break; }
    const attrs = s.slice(lt + m[0].length, j);
    i = j + 1;
    const name = m[2].toLowerCase(), closing = m[1] === '/';
    if (!closing && (name === 'script' || name === 'style')) { const e = low.indexOf('</' + name, i); i = e < 0 ? s.length : (s.indexOf('>', e) + 1 || s.length); continue; }
    if (name === 'table') {
      if (!closing) { if (stack.length >= 100) fail('LIMIT', 'Tables are nested too deeply.'); stack.push({ rows: [], row: null, cell: null, span: 1, slot: tables.length }); tables.push(null); }
      else if (stack.length) { const t = stack.pop(); finishRow(t); tables[t.slot] = t.rows; }
      continue;
    }
    if (!top) continue;
    if (name === 'tr') { finishRow(top); if (!closing) top.row = []; continue; }
    if (name === 'td' || name === 'th') {
      finishCell(top);
      if (!closing) { if (!top.row) top.row = []; top.cell = ''; const cs = /colspan\s*=\s*["']?(\d{1,3})/i.exec(attrs); top.span = cs ? Math.min(100, Math.max(1, Number(cs[1]))) : 1; }
      continue;
    }
    if (name === 'br' && top.cell !== null) top.cell += '\u0000';
    if ((name === 'p' || name === 'div' || name === 'li') && closing && top.cell !== null) top.cell += '\u0000';
  }
  while (stack.length) { const t = stack.pop(); finishRow(t); tables[t.slot] = t.rows; }
  return tables;
}

const SQL_QUOTE = { ansi: (x) => '"' + x.replace(/"/g, '""') + '"', mysql: (x) => '`' + x.replace(/`/g, '``') + '`', mssql: (x) => '[' + x.replace(/]/g, ']]') + ']' };
const FORMULA_START = new Set(['=', '+', '-', '@', '\t', '\r']);

function stats(values) {
  const nums = values.filter((v) => NUM.test(v.trim())).map((v) => Number(v.trim())).filter(Number.isFinite).sort((a, b) => a - b);
  const n = nums.length;
  if (!n) return { n };
  const sum = nums.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const median = n % 2 ? nums[(n - 1) / 2] : (nums[n / 2 - 1] + nums[n / 2]) / 2;
  const sd = n > 1 ? Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  return { n, sum, mean, median, min: nums[0], max: nums[n - 1], sd };
}

// ---------------------------------------------------------------------------------------

const INDENT = { id: 'indent', label: 'Indent', kind: 'enum', default: '2', options: [{ value: '2', label: '2 spaces' }, { value: '4', label: '4 spaces' }, { value: 'tab', label: 'Tab' }] };
const indentOf = (p) => (p.indent === 'tab' ? '\t' : ' '.repeat(Number(p.indent)));
const pretty = (v, p = { indent: '2' }) => JSON.stringify(v, null, indentOf(p));
const COLUMN = (label = 'Column', def = '1') => ({ id: 'column', label, kind: 'string', default: def, maxLength: 200, help: 'Header name or 1-based column number.' });
const show = (v) => trunc(JSON.stringify(v) ?? 'undefined', 200);

export const tools = [
  // ---- JSON ----
  tj({ id: 'data.json-format', slug: 'json-formatter', title: 'JSON formatter', summary: 'Pretty-print JSON with 2-space, 4-space or tab indentation, keeping key order and number spelling.', tags: ['json', 'format', 'developer', 'beautify'],
    params: [INDENT],
    run: (s, p) => { const x = cleanJson(s); parseJson(x); return reformatJson(x, indentOf(p)); },
    examples: [{ input: '{"b":1,"a":[1,2,{}],"c":{"x":1.50}}', output: '{\n  "b": 1,\n  "a": [\n    1,\n    2,\n    {}\n  ],\n  "c": {\n    "x": 1.50\n  }\n}' },
      { input: '{"a": 1,}', error: 'INPUT' }] }),
  tj({ id: 'data.json-minify', slug: 'json-minify', title: 'JSON minifier', summary: 'Remove all insignificant whitespace from JSON to make it as compact as possible.', tags: ['json', 'minify', 'developer'],
    run: (s) => { const x = cleanJson(s); parseJson(x); return reformatJson(x, ''); },
    examples: [{ input: '{\n  "a": [1, 2],\n  "b": "x y"\n}', output: '{"a":[1,2],"b":"x y"}' }, { input: '[1 2]', error: 'INPUT' }] }),
  tj({ id: 'data.json-validate', slug: 'json-validator', title: 'JSON validator', summary: 'Check whether text is valid JSON; shows basic statistics, or the line, column and reason of the first error.', tags: ['json', 'validate', 'lint', 'developer'],
    run: (s) => {
      const x = stripBom(requireText(s));
      if (!x.trim()) fail('INPUT', 'Enter some JSON.');
      let v;
      try { v = parseJson(x); } catch (e) { if (e.code !== 'INPUT') throw e; return `Invalid JSON\n${e.message.replace(/^Invalid JSON /, 'Error ')}`; }
      const st = jsonStats(v);
      return [`Valid JSON`, `Top-level type: ${typeName(v)}`, `Values: ${st.values}`, `Maximum depth: ${st.depth}`].join('\n');
    },
    examples: [{ input: '{"a":[1,2]}', output: 'Valid JSON\nTop-level type: object\nValues: 4\nMaximum depth: 2' },
      { input: '{\n  "a": 1\n  "b": 2\n}', output: 'Invalid JSON\nError at line 3, column 3: Expected "," or "}" after a property value.' }] }),
  tj({ id: 'data.json-sort-keys', slug: 'json-sort-keys', title: 'Sort JSON keys', summary: 'Sort object keys alphabetically at every level so JSON files diff and review cleanly.', tags: ['json', 'sort', 'developer'],
    params: [INDENT],
    run: (s, p) => pretty(sortKeysDeep(parseJson(s)), p),
    examples: [{ input: '{"b":1,"a":{"d":[{"z":1,"y":2}],"c":0}}', output: '{\n  "a": {\n    "c": 0,\n    "d": [\n      {\n        "y": 2,\n        "z": 1\n      }\n    ]\n  },\n  "b": 1\n}' }] }),
  tj({ id: 'data.json-to-csv', slug: 'json-to-csv', title: 'JSON to CSV', summary: 'Convert an array of JSON objects to CSV, using the union of keys as columns and dot paths for nested values.', tags: ['json', 'csv', 'convert', 'spreadsheet', 'excel'],
    params: [delimOut(), { id: 'flatten', label: 'Flatten nested values into dot-path columns', kind: 'bool', default: true }],
    run: (s, p) => {
      const recs = jsonRecords(parseJson(s)).map((r) => recordToPairs(r, p.flatten));
      const cols = [], index = new Map();
      for (const r of recs) for (const [k] of r) if (!index.has(k)) { index.set(k, cols.length); cols.push(k); }
      const body = recs.map((r) => { const row = Array(cols.length).fill(''); for (const [k, v] of r) row[index.get(k)] = cellText(v); return row; });
      return toCsv([cols, ...body], { delimiter: DELIMS[p.outDelimiter] });
    },
    examples: [{ input: '[{"name":"Ana","tags":["a","b"],"addr":{"city":"Cebu"}},{"name":"Bo, Jr.","age":30}]', output: 'name,tags.0,tags.1,addr.city,age\nAna,a,b,Cebu,\n"Bo, Jr.",,,,30' }, { input: '[', error: 'INPUT' }] }),
  ts({ id: 'data.csv-to-json', slug: 'csv-to-json', title: 'CSV to JSON', summary: 'Convert CSV or TSV into a JSON array of objects keyed by the header row, with optional number and boolean detection.', tags: ['csv', 'json', 'convert', 'spreadsheet'],
    params: [DELIM_IN, HEADER, INFER],
    run: (s, p) => { const t = table(s, p); return JSON.stringify(t.head ? csvObjects(t, p.infer) : t.body.map((r) => (p.infer ? r.map(inferCell) : r)), null, 2); },
    examples: [{ input: 'name,age,ok\nAna,30,true\n"Bo ""B""",007,no', params: { infer: true }, output: '[\n  {\n    "name": "Ana",\n    "age": 30,\n    "ok": true\n  },\n  {\n    "name": "Bo \\"B\\"",\n    "age": "007",\n    "ok": "no"\n  }\n]' },
      { input: 'a,b\n"unclosed,1', error: 'INPUT' }] }),
  tj({ id: 'data.json-to-yaml', slug: 'json-to-yaml', title: 'JSON to YAML', summary: 'Convert JSON to block-style YAML, quoting strings like "yes", "null" or "012" so they stay strings.', tags: ['json', 'yaml', 'convert', 'config', 'devops'],
    run: (s) => toYaml(parseJson(s)),
    examples: [{ input: '{"name":"river","on":"yes","ver":"1.10","list":[1,{"a":null}],"empty":[],"msg":"a: b"}', output: 'name: river\n"on": "yes"\nver: "1.10"\nlist:\n  - 1\n  - a: null\nempty: []\nmsg: "a: b"' }] }),
  tj({ id: 'data.yaml-to-json', slug: 'yaml-to-json', title: 'YAML to JSON', summary: 'Convert common YAML (maps, lists, quoted strings, comments, | blocks) to JSON; anchors, tags and multi-docs are rejected.', tags: ['yaml', 'json', 'convert', 'config', 'devops'],
    params: [INDENT],
    run: (s, p) => pretty(parseYaml(s), p),
    examples: [{ input: '# config\nname: river\nport: 8080\ntags: [a, "b c"]\nitems:\n  - id: 1\n    ok: true\n  - id: 2\nnote: |\n  line 1\n  line 2\n', output: '{\n  "name": "river",\n  "port": 8080,\n  "tags": [\n    "a",\n    "b c"\n  ],\n  "items": [\n    {\n      "id": 1,\n      "ok": true\n    },\n    {\n      "id": 2\n    }\n  ],\n  "note": "line 1\\nline 2\\n"\n}' },
      { input: 'base: &b\n  x: 1\nother: *b', error: 'UNSUPPORTED' }, { input: 'a: 1\n  b: 2', error: 'INPUT' }] }),
  tj({ id: 'data.json-flatten', slug: 'json-flatten', title: 'Flatten JSON', summary: 'Flatten nested JSON into a single-level object with dot-path keys such as user.address.city.', tags: ['json', 'flatten', 'developer'],
    params: [{ id: 'separator', label: 'Separator', kind: 'string', default: '.', maxLength: 5, required: true }],
    run: (s, p) => JSON.stringify(flattenJson(parseJson(s), p.separator), null, 2),
    examples: [{ input: '{"a":{"b":1,"c":[true,null]},"d":{}}', output: '{\n  "a.b": 1,\n  "a.c.0": true,\n  "a.c.1": null,\n  "d": {}\n}' }] }),
  tj({ id: 'data.json-unflatten', slug: 'json-unflatten', title: 'Unflatten JSON', summary: 'Rebuild nested JSON from dot-path keys; numeric segments 0..n become arrays. Safe against prototype pollution.', tags: ['json', 'unflatten', 'developer'],
    params: [{ id: 'separator', label: 'Separator', kind: 'string', default: '.', maxLength: 5, required: true }],
    run: (s, p) => JSON.stringify(unflattenJson(parseJson(s), p.separator), null, 2),
    examples: [{ input: '{"a.b":1,"a.c.0":true,"a.c.1":null}', output: '{\n  "a": {\n    "b": 1,\n    "c": [\n      true,\n      null\n    ]\n  }\n}' },
      { input: '{"a":1,"a.b":2}', error: 'INPUT' }] }),
  tj({ id: 'data.json-path', slug: 'json-path-extract', title: 'JSON path extractor', summary: 'Pull a value out of JSON with a simple path such as items[0].name or users[*].email. No code is evaluated.', tags: ['json', 'query', 'extract', 'developer'],
    params: [{ id: 'path', label: 'Path', kind: 'string', default: '', required: true, maxLength: 500, help: 'Dot and bracket path, e.g. a.b[0].c, ["my key"], items[*].id' },
      { id: 'raw', label: 'Output strings without quotes', kind: 'bool', default: true }],
    run: (s, p) => { const { values, wildcard } = jsonPathGet(parseJson(s), p.path); if (wildcard) return JSON.stringify(values, null, 2); const v = values[0]; return p.raw && typeof v === 'string' ? v : JSON.stringify(v, null, 2); },
    examples: [{ input: '{"users":[{"email":"a@x.example"},{"email":"b@x.example"}]}', params: { path: 'users[1].email' }, output: 'b@x.example' },
      { input: '{"users":[{"email":"a@x.example"},{"email":"b@x.example"}]}', params: { path: '$.users[*].email' }, output: '[\n  "a@x.example",\n  "b@x.example"\n]' },
      { input: '{"a":{}}', params: { path: 'a.constructor' }, error: 'INPUT' }] }),
  tj({ id: 'data.json-to-typescript', slug: 'json-to-typescript', title: 'JSON to TypeScript', summary: 'Generate TypeScript interfaces from a sample JSON value, marking keys missing in some objects as optional.', tags: ['json', 'typescript', 'types', 'developer'],
    params: [{ id: 'rootName', label: 'Root type name', kind: 'string', default: 'Root', maxLength: 60 }],
    run: (s, p) => jsonToTypeScript(parseJson(s), p.rootName || 'Root'),
    examples: [{ input: '{"id":1,"name":"Ana","tags":["x"],"posts":[{"title":"Hi","draft":true},{"title":"Yo"}],"meta":null}', output: 'export interface Root {\n  id: number;\n  name: string;\n  tags: string[];\n  posts: PostsItem[];\n  meta: null;\n}\n\nexport interface PostsItem {\n  title: string;\n  draft?: boolean;\n}' }] }),
  tj({ id: 'data.json-to-schema', slug: 'json-to-json-schema', title: 'JSON to JSON Schema', summary: 'Infer a JSON Schema (draft 2020-12) from sample JSON: types, nested properties and required keys.', tags: ['json', 'schema', 'validate', 'developer', 'api'],
    run: (s) => JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', ...schemaOf(inferT(parseJson(s))) }, null, 2),
    examples: [{ input: '[{"id":1,"n":1.5},{"id":2}]', output: '{\n  "$schema": "https://json-schema.org/draft/2020-12/schema",\n  "type": "array",\n  "items": {\n    "type": "object",\n    "properties": {\n      "id": {\n        "type": "integer"\n      },\n      "n": {\n        "type": "number"\n      }\n    },\n    "required": [\n      "id"\n    ]\n  }\n}' }] }),
  tj({ id: 'data.jsonl-to-json', slug: 'jsonl-to-json-array', title: 'JSON Lines to JSON array', summary: 'Combine JSON Lines (one JSON value per line, also called NDJSON) into a single JSON array.', tags: ['json', 'jsonl', 'ndjson', 'logs', 'convert'],
    params: [INDENT],
    run: (s, p) => {
      const out = [];
      for (const [j, l] of lines(requireText(s)).entries()) {
        if (!l.trim()) continue;
        try { out.push(parseJson(l)); } catch (e) { if (e.code !== 'INPUT') throw e; fail('INPUT', `Line ${j + 1} is not valid JSON${e.detail ? ` (column ${e.detail.column}: ${e.detail.reason})` : ''}.`, { line: j + 1 }); }
      }
      if (!out.length) fail('INPUT', 'Enter one JSON value per line.');
      return pretty(out, p);
    },
    examples: [{ input: '{"a":1}\n\n{"a":2}\n', output: '[\n  {\n    "a": 1\n  },\n  {\n    "a": 2\n  }\n]' }, { input: '{"a":1}\n{a:2}', error: 'INPUT' }] }),
  tj({ id: 'data.json-to-jsonl', slug: 'json-array-to-jsonl', title: 'JSON array to JSON Lines', summary: 'Write each item of a JSON array on its own line as compact JSON (JSON Lines / NDJSON).', tags: ['json', 'jsonl', 'ndjson', 'convert'],
    run: (s) => { const v = parseJson(s); return (Array.isArray(v) ? v : [v]).map((x) => JSON.stringify(x)).join('\n'); },
    examples: [{ input: '[{"a": 1}, [2, 3], "x"]', output: '{"a":1}\n[2,3]\n"x"' }] }),
  tj({ id: 'data.json-diff', slug: 'json-diff', title: 'Compare two JSON documents', summary: 'List the paths added, removed or changed between two JSON documents, ignoring formatting and key order.', tags: ['json', 'diff', 'compare', 'developer'],
    params: [{ id: 'revised', label: 'Revised JSON', kind: 'textarea', default: '', required: true, maxLength: 2_000_000 }],
    run: (s, p) => {
      const a = parseJson(s);
      let b;
      try { b = parseJson(p.revised); } catch (e) { fail(e.code === 'INPUT' ? 'PARAM' : e.code, 'Revised JSON: ' + e.message); }
      const d = jsonDiff(a, b);
      if (!d.length) return 'No differences.';
      const c = (op) => d.filter((x) => x.op === op).length;
      const head = `${d.length}${d.length >= 10000 ? '+' : ''} difference${d.length === 1 ? '' : 's'}: ${c('+')} added, ${c('-')} removed, ${c('~')} changed`;
      return [head, ...d.map((x) => `${x.op} ${x.path || '(root)'}: ${x.op === '+' ? show(x.after) : x.op === '-' ? show(x.before) : `${show(x.before)} → ${show(x.after)}`}`)].join('\n');
    },
    examples: [{ input: '{"a":1,"b":[1,2],"c":{"d":"x"}}', params: { revised: '{"c":{"d":"y"},"b":[1],"a":1,"e":true}' }, output: '3 differences: 1 added, 1 removed, 1 changed\n- b[1]: 2\n~ c.d: "x" → "y"\n+ e: true' },
      { input: '{}', params: { revised: '{' }, error: 'PARAM' }] }),
  tj({ id: 'data.json-stats', slug: 'json-statistics', title: 'JSON statistics', summary: 'Summarise a JSON document: counts of each value type, keys, distinct keys, nesting depth and largest array.', tags: ['json', 'analysis', 'developer'],
    run: (s) => {
      const v = parseJson(s), st = jsonStats(v);
      return [`Top-level type: ${typeName(v)}`, `Total values: ${st.values}`, `Objects: ${st.objects}`, `Arrays: ${st.arrays}`, `Strings: ${st.strings}`, `Numbers: ${st.numbers}`, `Booleans: ${st.booleans}`, `Nulls: ${st.nulls}`,
        `Object keys: ${st.keys}`, `Distinct key names: ${st.distinct.size}`, `Maximum depth: ${st.depth}`, `Largest array: ${st.maxArray} items`, `Longest string: ${st.maxString} characters`].join('\n');
    },
    examples: [{ input: '{"a":[1,"xy",null],"b":{"a":true}}', output: 'Top-level type: object\nTotal values: 7\nObjects: 2\nArrays: 1\nStrings: 1\nNumbers: 1\nBooleans: 1\nNulls: 1\nObject keys: 3\nDistinct key names: 2\nMaximum depth: 2\nLargest array: 3 items\nLongest string: 2 characters' }] }),
  tj({ id: 'data.json-to-xml', slug: 'json-to-xml', title: 'JSON to XML', summary: 'Convert JSON to indented XML; "@name" keys become attributes, "#text" becomes text and arrays repeat elements.', tags: ['json', 'xml', 'convert'],
    params: [{ id: 'rootName', label: 'Root element (when needed)', kind: 'string', default: 'root', maxLength: 60 }],
    run: (s, p) => jsonToXml(parseJson(s), p.rootName || 'root'),
    examples: [{ input: '{"book":{"@id":"7","title":"A & B","tag":["x","y"],"note":null}}', output: '<?xml version="1.0" encoding="UTF-8"?>\n<book id="7">\n  <title>A &amp; B</title>\n  <tag>x</tag>\n  <tag>y</tag>\n  <note/>\n</book>' }] }),
  tj({ id: 'data.xml-to-json', slug: 'xml-to-json', title: 'XML to JSON', summary: 'Convert simple XML to JSON ("@" attributes, "#text", repeated elements as arrays). DOCTYPE and custom entities are refused.', tags: ['xml', 'json', 'convert'],
    params: [INDENT],
    run: (s, p) => pretty(xmlToJson(s), p),
    examples: [{ input: '<?xml version="1.0"?>\n<book id="7"><title>A &amp; B</title><tag>x</tag><tag>y</tag><!-- c --><note/></book>', output: '{\n  "book": {\n    "@id": "7",\n    "title": "A & B",\n    "tag": [\n      "x",\n      "y"\n    ],\n    "note": ""\n  }\n}' },
      { input: '<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>', error: 'UNSUPPORTED' }, { input: '<a><b></a>', error: 'INPUT' }] }),

  // ---- Spreadsheet / CSV ----
  ts({ id: 'data.csv-to-markdown', slug: 'csv-to-markdown-table', title: 'CSV to Markdown table', summary: 'Turn CSV or TSV into an aligned Markdown table for READMEs, docs and chat, escaping pipe characters.', tags: ['csv', 'markdown', 'table', 'docs'],
    params: [DELIM_IN, HEADER, { id: 'align', label: 'Alignment', kind: 'enum', default: 'none', options: [{ value: 'none', label: 'Default' }, { value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }] }],
    run: (s, p) => { const t = table(s, p); return mdTable(t.head || t.body[0].map((_, j) => `Column ${j + 1}`), t.body, p.align); },
    examples: [{ input: 'name,note\nAna,a|b\nBo,ok', output: '| name | note |\n| ---- | ---- |\n| Ana  | a\\|b |\n| Bo   | ok   |' }] }),
  ts({ id: 'data.csv-to-html', slug: 'csv-to-html-table', title: 'CSV to HTML table', summary: 'Turn CSV or TSV into a clean HTML table with thead and tbody; every cell is HTML-escaped.', tags: ['csv', 'html', 'table', 'web'],
    params: [DELIM_IN, HEADER],
    run: (s, p) => {
      const t = table(s, p);
      const cell = (tag, c) => `<${tag}>${escHtml(c).replace(/\r\n|\n|\r/g, '<br>')}</${tag}>`;
      const out = ['<table>'];
      if (t.head) out.push('  <thead>', `    <tr>${t.head.map((c) => cell('th', c)).join('')}</tr>`, '  </thead>');
      out.push('  <tbody>', ...t.body.map((r) => `    <tr>${r.map((c) => cell('td', c)).join('')}</tr>`), '  </tbody>', '</table>');
      return out.join('\n');
    },
    examples: [{ input: 'a,b\n<x>,"1\n2"', output: '<table>\n  <thead>\n    <tr><th>a</th><th>b</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>&lt;x&gt;</td><td>1<br>2</td></tr>\n  </tbody>\n</table>' }] }),
  ts({ id: 'data.csv-delimiter', slug: 'csv-change-delimiter', title: 'Change CSV delimiter (CSV ⇄ TSV)', summary: 'Convert between comma, semicolon, tab (TSV) and pipe separated values, re-quoting fields correctly.', tags: ['csv', 'tsv', 'convert', 'excel'],
    params: [DELIM_IN, delimOut('tab')],
    run: (s, p) => toCsv(readCsv(s, p.delimiter).rows, { delimiter: DELIMS[p.outDelimiter] }),
    examples: [{ input: 'a;b\n"x;y";2', params: { outDelimiter: 'comma' }, output: 'a,b\nx;y,2' }, { input: 'a,b\n"1,5",2', output: 'a\tb\n1,5\t2' }] }),
  ts({ id: 'data.csv-transpose', slug: 'csv-transpose', title: 'Transpose CSV', summary: 'Swap rows and columns of CSV data, so the first column becomes the header row and vice versa.', tags: ['csv', 'transpose', 'pivot', 'spreadsheet'],
    params: [DELIM_IN],
    run: (s, p) => { const { rows, d } = readCsv(s, p.delimiter); const r = rect(rows); return toCsv(r[0].map((_, j) => r.map((row) => row[j])), { delimiter: d }); },
    examples: [{ input: 'a,b,c\n1,2', output: 'a,1\nb,2\nc,' }] }),
  ts({ id: 'data.csv-dedupe', slug: 'csv-remove-duplicate-rows', title: 'Remove duplicate CSV rows', summary: 'Keep the first occurrence of each row (optionally by one key column), ignoring case or spaces if you choose.', tags: ['csv', 'dedupe', 'clean', 'spreadsheet'],
    params: [DELIM_IN, HEADER, { id: 'column', label: 'Compare only this column (optional)', kind: 'string', default: '', maxLength: 200 }, { id: 'ignoreCase', label: 'Ignore case', kind: 'bool', default: false }, { id: 'trim', label: 'Ignore surrounding spaces', kind: 'bool', default: true }],
    run: (s, p) => {
      const t = table(s, p);
      const k = p.column.trim() ? colIndex(t.head, p.column, t.width) : -1;
      const norm = (c) => { let x = p.trim ? c.trim() : c; if (p.ignoreCase) x = x.toLowerCase(); return x; };
      const seen = new Set();
      return emit(t, t.body.filter((r) => { const key = k >= 0 ? norm(r[k]) : r.map(norm).join('\u0000'); if (seen.has(key)) return false; seen.add(key); return true; }));
    },
    examples: [{ input: 'id,name\n1,Ana\n2,ana \n1,Ana', params: { ignoreCase: true }, output: 'id,name\n1,Ana\n2,ana ' }, { input: 'id,name\n1,Ana\n2,ana \n1,Bo', params: { column: 'id' }, output: 'id,name\n1,Ana\n2,ana ' }] }),
  ts({ id: 'data.csv-sort', slug: 'csv-sort-by-column', title: 'Sort CSV by column', summary: 'Sort CSV rows by a column naturally (2 before 10), numerically or as plain text, ascending or descending.', tags: ['csv', 'sort', 'spreadsheet'],
    params: [DELIM_IN, HEADER, COLUMN('Sort by column'), { id: 'mode', label: 'Compare as', kind: 'enum', default: 'natural', options: [{ value: 'natural', label: 'Natural (text with numbers)' }, { value: 'numeric', label: 'Numbers (non-numbers last)' }, { value: 'text', label: 'Exact text' }] },
      { id: 'order', label: 'Order', kind: 'enum', default: 'asc', options: [{ value: 'asc', label: 'Ascending' }, { value: 'desc', label: 'Descending' }] }],
    run: (s, p) => {
      const t = table(s, p);
      const k = colIndex(t.head, p.column, t.width);
      const dir = p.order === 'desc' ? -1 : 1;
      const num = (v) => (NUM.test(v.trim()) ? Number(v.trim()) : NaN);
      const cmp = p.mode === 'numeric'
        ? (a, b) => { const x = num(a[k]), y = num(b[k]); if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) - Number.isNaN(y); return (x - y) * dir; }
        : p.mode === 'text' ? (a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * dir : (a, b) => collator.compare(a[k], b[k]) * dir;
      return emit(t, [...t.body].sort(cmp));
    },
    examples: [{ input: 'item,qty\nb10,5\nb2,x\nb1,20', params: { column: 'item' }, output: 'item,qty\nb1,20\nb2,x\nb10,5' }, { input: 'item,qty\nb10,5\nb2,x\nb1,20', params: { column: '2', mode: 'numeric', order: 'desc' }, output: 'item,qty\nb1,20\nb10,5\nb2,x' }, { input: 'a\n1', params: { column: 'zzz' }, error: 'PARAM' }] }),
  ts({ id: 'data.csv-filter', slug: 'csv-filter-rows', title: 'Filter CSV rows', summary: 'Keep only the rows where a column contains, equals, starts with or is empty (or the opposite). Literal text only.', tags: ['csv', 'filter', 'spreadsheet'],
    params: [DELIM_IN, HEADER, COLUMN(), { id: 'op', label: 'Condition', kind: 'enum', default: 'contains', options: [{ value: 'contains', label: 'contains' }, { value: 'not-contains', label: 'does not contain' }, { value: 'equals', label: 'equals' }, { value: 'not-equals', label: 'does not equal' }, { value: 'starts', label: 'starts with' }, { value: 'ends', label: 'ends with' }, { value: 'empty', label: 'is empty' }, { value: 'not-empty', label: 'is not empty' }] },
      { id: 'value', label: 'Value', kind: 'string', default: '', maxLength: 1000 }, { id: 'ignoreCase', label: 'Ignore case', kind: 'bool', default: true }],
    run: (s, p) => {
      const t = table(s, p);
      const k = colIndex(t.head, p.column, t.width);
      const f = (x) => (p.ignoreCase ? x.toLowerCase() : x);
      const v = f(p.value);
      const test = { contains: (c) => f(c).includes(v), 'not-contains': (c) => !f(c).includes(v), equals: (c) => f(c) === v, 'not-equals': (c) => f(c) !== v, starts: (c) => f(c).startsWith(v), ends: (c) => f(c).endsWith(v), empty: (c) => !c.trim(), 'not-empty': (c) => !!c.trim() }[p.op];
      return emit(t, t.body.filter((r) => test(r[k])));
    },
    examples: [{ input: 'name,city\nAna,Cebu\nBo,Manila\nCy,cebu city', params: { column: 'city', op: 'starts', value: 'CEBU' }, output: 'name,city\nAna,Cebu\nCy,cebu city' }] }),
  ts({ id: 'data.csv-columns', slug: 'csv-select-columns', title: 'Select, reorder or remove CSV columns', summary: 'Keep only the columns you list (in your order) or remove them, by header name or 1-based number.', tags: ['csv', 'columns', 'spreadsheet'],
    params: [DELIM_IN, HEADER, { id: 'columns', label: 'Columns', kind: 'string', default: '', required: true, maxLength: 2000, help: 'Comma-separated names or numbers, e.g. email, name or 3, 1' },
      { id: 'mode', label: 'Action', kind: 'enum', default: 'keep', options: [{ value: 'keep', label: 'Keep these, in this order' }, { value: 'remove', label: 'Remove these' }] }],
    run: (s, p) => {
      const t = table(s, p);
      const ks = colList(t.head, p.columns, t.width);
      const pick = p.mode === 'keep' ? ks : t.head ? t.head.map((_, j) => j).filter((j) => !ks.includes(j)) : Array.from({ length: t.width }, (_, j) => j).filter((j) => !ks.includes(j));
      if (!pick.length) fail('PARAM', 'That would remove every column.');
      return emit(t, t.body.map((r) => pick.map((j) => r[j])), t.head && pick.map((j) => t.head[j]));
    },
    examples: [{ input: 'id,name,email\n1,Ana,a@x.example', params: { columns: 'email, 1' }, output: 'email,id\na@x.example,1' }, { input: 'id,name,email\n1,Ana,a@x.example', params: { columns: 'name', mode: 'remove' }, output: 'id,email\n1,a@x.example' }] }),
  ts({ id: 'data.csv-column-stats', slug: 'csv-column-statistics', title: 'CSV column statistics', summary: 'For every column: row count, empty and unique values, and for numbers the sum, mean, median, min, max and sample standard deviation.', tags: ['csv', 'statistics', 'analysis', 'spreadsheet'],
    params: [DELIM_IN, HEADER],
    run: (s, p) => {
      const t = table(s, p);
      const head = ['column', 'rows', 'empty', 'unique', 'numeric', 'sum', 'mean', 'median', 'min', 'max', 'stdev_sample'];
      const out = Array.from({ length: t.width }, (_, j) => {
        const vals = t.body.map((r) => r[j]);
        const filled = vals.filter((v) => v.trim());
        const st = stats(filled);
        const f = (x) => (x === null || x === undefined ? '' : fmtNum(x));
        return [t.head ? t.head[j] : `Column ${j + 1}`, String(vals.length), String(vals.length - filled.length), String(new Set(filled).size), String(st.n), f(st.sum), f(st.mean), f(st.median), f(st.min), f(st.max), f(st.sd)];
      });
      return toCsv([head, ...out]);
    },
    examples: [{ input: 'name,score\nAna,10\nBo,\nCy,20\nDi,30', output: 'column,rows,empty,unique,numeric,sum,mean,median,min,max,stdev_sample\nname,4,0,4,0,,,,,,\nscore,4,1,3,3,60,20,20,10,30,10' }] }),
  ts({ id: 'data.csv-remove-empty', slug: 'csv-remove-empty-rows-columns', title: 'Remove empty CSV rows and columns', summary: 'Delete rows and/or columns in which every cell is empty or only whitespace.', tags: ['csv', 'clean', 'spreadsheet'],
    params: [DELIM_IN, { id: 'rows', label: 'Remove empty rows', kind: 'bool', default: true }, { id: 'columns', label: 'Remove empty columns', kind: 'bool', default: true }],
    run: (s, p) => {
      const { rows, d } = readCsv(s, p.delimiter);
      let r = rect(rows);
      if (p.rows) r = r.filter((row) => row.some((c) => c.trim()));
      if (p.columns && r.length) { const keep = r[0].map((_, j) => r.some((row) => row[j].trim())); r = r.map((row) => row.filter((_, j) => keep[j])); }
      r = r.filter((row) => row.length);
      return r.length ? toCsv(r, { delimiter: d }) : '';
    },
    examples: [{ input: 'a,,b\n , ,\n1,,2', output: 'a,b\n1,2' }] }),
  ts({ id: 'data.csv-trim', slug: 'csv-trim-cells', title: 'Trim CSV cells', summary: 'Remove leading and trailing spaces from every cell, optionally collapsing repeated inner spaces.', tags: ['csv', 'clean', 'whitespace', 'spreadsheet'],
    params: [DELIM_IN, { id: 'collapse', label: 'Collapse repeated spaces inside cells', kind: 'bool', default: false }],
    run: (s, p) => { const { rows, d } = readCsv(s, p.delimiter); return toCsv(rows.map((r) => r.map((c) => (p.collapse ? c.replace(/[ \t\u00a0]+/g, ' ') : c).trim())), { delimiter: d }); },
    examples: [{ input: ' a , b  c \n" x ",y', params: { collapse: true }, output: 'a,b c\nx,y' }] }),
  ts({ id: 'data.csv-row-numbers', slug: 'csv-add-row-numbers', title: 'Add row numbers to CSV', summary: 'Insert a first column that numbers each data row, starting from the number you choose.', tags: ['csv', 'number', 'spreadsheet'],
    params: [DELIM_IN, HEADER, { id: 'name', label: 'Column name', kind: 'string', default: '#', maxLength: 100 }, { id: 'start', label: 'Start at', kind: 'int', default: 1, min: 0, max: 1_000_000_000 }],
    run: (s, p) => { const t = table(s, p); return emit(t, t.body.map((r, j) => [String(p.start + j), ...r]), t.head && [p.name, ...t.head]); },
    examples: [{ input: 'name\nAna\nBo', output: '#,name\n1,Ana\n2,Bo' }] }),
  ts({ id: 'data.csv-split-column', slug: 'csv-split-column', title: 'Split a CSV column', summary: 'Split one column into several on a separator such as a space or "-", for example full name into first and last.', tags: ['csv', 'split', 'columns', 'spreadsheet'],
    params: [DELIM_IN, HEADER, COLUMN('Column to split'), { id: 'separator', label: 'Separator', kind: 'string', default: ' ', required: true, maxLength: 20 },
      { id: 'maxParts', label: 'Maximum parts (0 = no limit)', kind: 'int', default: 0, min: 0, max: 100 }, { id: 'keep', label: 'Keep the original column', kind: 'bool', default: false }],
    run: (s, p) => {
      const t = table(s, p);
      const k = colIndex(t.head, p.column, t.width);
      const parts = t.body.map((r) => { const x = r[k].split(p.separator); return p.maxParts && x.length > p.maxParts ? [...x.slice(0, p.maxParts - 1), x.slice(p.maxParts - 1).join(p.separator)] : x; });
      const n = maxOf(parts, (x) => x.length, 1);
      if (n > 1000) fail('LIMIT', 'Splitting would create more than 1000 columns; set a maximum number of parts.');
      const pad = (x) => [...x, ...Array(n - x.length).fill('')];
      const name = t.head ? t.head[k] : `Column ${k + 1}`;
      const head = t.head && [...t.head.slice(0, k), ...(p.keep ? [t.head[k]] : []), ...Array.from({ length: n }, (_, j) => `${name} ${j + 1}`), ...t.head.slice(k + 1)];
      return emit(t, t.body.map((r, j) => [...r.slice(0, k), ...(p.keep ? [r[k]] : []), ...pad(parts[j]), ...r.slice(k + 1)]), head);
    },
    examples: [{ input: 'id,full name\n1,Ana Cruz\n2,Bo De La Paz', params: { column: 'full name', maxParts: 2 }, output: 'id,full name 1,full name 2\n1,Ana,Cruz\n2,Bo,De La Paz' }] }),
  ts({ id: 'data.csv-merge', slug: 'csv-merge', title: 'Merge or join two CSV files', summary: 'Append a second CSV below the first (matching headers by name) or join them on a key column (inner or left join).', tags: ['csv', 'merge', 'join', 'vlookup', 'spreadsheet'],
    params: [DELIM_IN, { id: 'other', label: 'Second CSV', kind: 'textarea', default: '', required: true, maxLength: 2_000_000 },
      { id: 'mode', label: 'How to combine', kind: 'enum', default: 'append', options: [{ value: 'append', label: 'Append rows (align headers)' }, { value: 'inner', label: 'Inner join on key' }, { value: 'left', label: 'Left join on key' }] },
      { id: 'key', label: 'Key column (for joins)', kind: 'string', default: '', maxLength: 200 }],
    run: (s, p) => {
      const a = table(s, { delimiter: p.delimiter, header: true });
      let b;
      try { b = table(p.other, { delimiter: 'auto', header: true }); } catch (e) { fail(e.code === 'INPUT' ? 'PARAM' : e.code, 'Second CSV: ' + e.message); }
      if (p.mode === 'append') {
        const head = [...a.head];
        for (const h of b.head) if (!head.includes(h)) head.push(h);
        const map = b.head.map((h) => head.indexOf(h));
        const pad = (r) => [...r, ...Array(head.length - r.length).fill('')];
        return emit(a, [...a.body.map(pad), ...b.body.map((r) => { const row = Array(head.length).fill(''); r.forEach((c, j) => { if (row[map[j]] === '') row[map[j]] = c; }); return row; })], head);
      }
      if (!p.key.trim()) fail('PARAM', 'Choose the key column that both files share.');
      const ka = colIndex(a.head, p.key, a.width, 'Key column'), kb = colIndex(b.head, p.key, b.width, 'Key column');
      const extra = b.head.map((_, j) => j).filter((j) => j !== kb);
      const head = [...a.head, ...extra.map((j) => (a.head.includes(b.head[j]) ? `${b.head[j]} (2)` : b.head[j]))];
      const index = new Map();
      for (const r of b.body) { const list = index.get(r[kb]); if (list) list.push(r); else index.set(r[kb], [r]); }
      const out = [];
      for (const r of a.body) {
        const m = index.get(r[ka]);
        if (m) for (const x of m) out.push([...r, ...extra.map((j) => x[j])]);
        else if (p.mode === 'left') out.push([...r, ...extra.map(() => '')]);
        if (out.length > 1_000_000) fail('LIMIT', 'The join produces more than 1,000,000 rows.');
      }
      return emit(a, out, head);
    },
    examples: [{ input: 'id,name\n1,Ana\n2,Bo', params: { other: 'name,id,city\nCy,3,Davao', mode: 'append' }, output: 'id,name,city\n1,Ana,\n2,Bo,\n3,Cy,Davao' },
      { input: 'id,name\n1,Ana\n2,Bo', params: { other: 'id,city\n1,Cebu\n1,Iloilo', mode: 'left', key: 'id' }, output: 'id,name,city\n1,Ana,Cebu\n1,Ana,Iloilo\n2,Bo,' },
      { input: 'id,name\n1,Ana', params: { other: 'id,city\n1,Cebu', mode: 'inner', key: 'nope' }, error: 'PARAM' }] }),
  ts({ id: 'data.csv-formula-sanitize', slug: 'csv-injection-sanitizer', title: 'CSV formula injection sanitizer', summary: 'Neutralise cells starting with = + - @ tab or carriage return by prefixing an apostrophe, as OWASP recommends for CSV exports.', tags: ['csv', 'security', 'excel', 'owasp'],
    params: [DELIM_IN, { id: 'keepNumbers', label: 'Leave plain numbers like -12.5 unchanged', kind: 'bool', default: true }],
    run: (s, p) => {
      const { rows, d } = readCsv(s, p.delimiter);
      const plainNumber = /^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/;
      return toCsv(rows.map((r) => r.map((c) => (c && FORMULA_START.has(c[0]) && !(p.keepNumbers && plainNumber.test(c)) ? "'" + c : c))), { delimiter: d });
    },
    examples: [{ input: 'name,value\n=HYPERLINK("http://x.example"),-5\n@SUM(A1),+1-2', output: 'name,value\n"\'=HYPERLINK(""http://x.example"")",-5\n\'@SUM(A1),\'+1-2' }] }),
  ts({ id: 'data.csv-fill-down', slug: 'csv-fill-down', title: 'Fill down blank CSV cells', summary: 'Fill empty cells with the value above them, as in spreadsheets exported with merged or grouped cells.', tags: ['csv', 'clean', 'fill', 'spreadsheet'],
    params: [DELIM_IN, HEADER, { id: 'columns', label: 'Columns (blank = all)', kind: 'string', default: '', maxLength: 2000 }],
    run: (s, p) => {
      const t = table(s, p);
      const ks = p.columns.trim() ? colList(t.head, p.columns, t.width) : Array.from({ length: t.width }, (_, j) => j);
      const last = Array(t.width).fill('');
      return emit(t, t.body.map((r) => { const row = [...r]; for (const k of ks) { if (row[k].trim()) last[k] = row[k]; else row[k] = last[k]; } return row; }));
    },
    examples: [{ input: 'region,city\nNorth,A\n,B\nSouth,C\n,D', output: 'region,city\nNorth,A\nNorth,B\nSouth,C\nSouth,D' }] }),
  ts({ id: 'data.csv-find-replace', slug: 'csv-find-replace', title: 'Find and replace in CSV', summary: 'Replace literal text in one column or every column, or replace whole cells that match exactly.', tags: ['csv', 'replace', 'clean', 'spreadsheet'],
    params: [DELIM_IN, HEADER, { id: 'column', label: 'Column (blank = all)', kind: 'string', default: '', maxLength: 200 }, { id: 'find', label: 'Find', kind: 'string', default: '', required: true, maxLength: 1000 },
      { id: 'replace', label: 'Replace with', kind: 'string', default: '', maxLength: 2000 }, { id: 'ignoreCase', label: 'Ignore case', kind: 'bool', default: false }, { id: 'wholeCell', label: 'Match whole cell only', kind: 'bool', default: false }],
    run: (s, p) => {
      const t = table(s, p);
      const k = p.column.trim() ? colIndex(t.head, p.column, t.width) : -1;
      const re = new RegExp(escapeRe(p.find), 'gu' + (p.ignoreCase ? 'i' : ''));
      const low = p.find.toLowerCase();
      const fix = (c) => (p.wholeCell ? ((p.ignoreCase ? c.toLowerCase() === low : c === p.find) ? p.replace : c) : c.replace(re, () => p.replace));
      return emit(t, t.body.map((r) => r.map((c, j) => (k < 0 || j === k ? fix(c) : c))));
    },
    examples: [{ input: 'name,status\nn/a,N/A\nAna,ok', params: { column: 'status', find: 'n/a', replace: '', ignoreCase: true, wholeCell: true }, output: 'name,status\nn/a,\nAna,ok' }] }),
  ts({ id: 'data.csv-to-sql', slug: 'csv-to-sql-insert', title: 'CSV to SQL INSERT statements', summary: 'Generate SQL INSERT statements from CSV with safely quoted identifiers and string values; empty cells can become NULL.', tags: ['csv', 'sql', 'database', 'developer'],
    params: [DELIM_IN, HEADER, { id: 'table', label: 'Table name', kind: 'string', default: 'my_table', required: true, maxLength: 200 },
      { id: 'dialect', label: 'Identifier quoting', kind: 'enum', default: 'ansi', options: [{ value: 'ansi', label: 'Standard "double quotes" (PostgreSQL, SQLite)' }, { value: 'mysql', label: 'MySQL `backticks`' }, { value: 'mssql', label: 'SQL Server [brackets]' }] },
      { id: 'numbers', label: 'Leave plain numbers unquoted', kind: 'bool', default: true }, { id: 'nulls', label: 'Empty cells become NULL', kind: 'bool', default: true },
      { id: 'batch', label: 'Rows per INSERT', kind: 'int', default: 1, min: 1, max: 1000 }],
    run: (s, p) => {
      const t = table(s, p);
      const q = SQL_QUOTE[p.dialect];
      const cols = (t.head || t.body[0].map((_, j) => `col${j + 1}`)).map((h, j) => q(h.trim() || `col${j + 1}`)).join(', ');
      const tbl = p.table.split('.').map((x) => q(x.trim())).join('.');
      const val = (v) => {
        if (p.nulls && !v.trim()) return 'NULL';
        if (p.numbers && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v)) return v;
        return "'" + (p.dialect === 'mysql' ? v.replace(/\\/g, '\\\\') : v).replace(/'/g, "''") + "'";
      };
      const out = [];
      for (let j = 0; j < t.body.length; j += p.batch) {
        const tuples = t.body.slice(j, j + p.batch).map((r) => `(${r.map(val).join(', ')})`);
        out.push(p.batch === 1 ? `INSERT INTO ${tbl} (${cols}) VALUES ${tuples[0]};` : `INSERT INTO ${tbl} (${cols}) VALUES\n  ${tuples.join(',\n  ')};`);
      }
      return out.join('\n');
    },
    examples: [{ input: 'id,name,note\n1,O\'Brien,\n2,"Ana ""A""",x', output: 'INSERT INTO "my_table" ("id", "name", "note") VALUES (1, \'O\'\'Brien\', NULL);\nINSERT INTO "my_table" ("id", "name", "note") VALUES (2, \'Ana "A"\', \'x\');' }] }),
  ts({ id: 'data.csv-to-jsonl', slug: 'csv-to-json-lines', title: 'CSV to JSON Lines', summary: 'Convert each CSV row into one compact JSON object per line (JSON Lines / NDJSON) for logs, imports and AI datasets.', tags: ['csv', 'jsonl', 'ndjson', 'convert', 'ai'],
    params: [DELIM_IN, INFER],
    run: (s, p) => csvObjects(table(s, { delimiter: p.delimiter, header: true }), p.infer).map((o) => JSON.stringify(o)).join('\n'),
    examples: [{ input: 'prompt,score\n"Hi, there",5', params: { infer: true }, output: '{"prompt":"Hi, there","score":5}' }] }),
  ts({ id: 'data.markdown-table-to-csv', slug: 'markdown-table-to-csv', title: 'Markdown table to CSV', summary: 'Convert the first Markdown (GitHub-style) table in your text into CSV, unescaping \\| and <br>.', tags: ['markdown', 'csv', 'table', 'convert'],
    params: [delimOut()],
    run: (s, p) => {
      const ls = lines(requireText(s));
      const at = ls.findIndex((l, j) => l.includes('|') && j + 1 < ls.length && MD_SEP.test(ls[j + 1]) && ls[j + 1].includes('-'));
      if (at < 0) fail('INPUT', 'No Markdown table found. A table needs a header row and a separator row like | --- | --- |.');
      const rows = [splitMdRow(ls[at])];
      for (let j = at + 2; j < ls.length && ls[j].includes('|'); j++) rows.push(splitMdRow(ls[j]));
      return toCsv(rect(rows), { delimiter: DELIMS[p.outDelimiter] });
    },
    examples: [{ input: 'Intro\n\n| name | note |\n|:-----|-----:|\n| Ana  | a\\|b |\n| Bo   | x, y<br>z |\n\nAfter', output: 'name,note\nAna,a|b\nBo,"x, y\nz"' }, { input: 'no table here', error: 'INPUT' }] }),
  ts({ id: 'data.html-table-to-csv', slug: 'html-table-to-csv', title: 'HTML table to CSV', summary: 'Extract a table from pasted HTML into CSV; tags are stripped, entities decoded and colspan filled with blanks.', tags: ['html', 'csv', 'table', 'scrape', 'convert'],
    params: [{ id: 'table', label: 'Table number', kind: 'int', default: 1, min: 1, max: 1000 }, delimOut()],
    run: (s, p) => {
      const tables = htmlTables(requireText(s));
      if (!tables.length) fail('INPUT', 'No <table> found in the HTML.');
      if (p.table > tables.length) fail('PARAM', `The HTML has only ${tables.length} table${tables.length === 1 ? '' : 's'}.`);
      const rows = tables[p.table - 1];
      if (!rows.length) fail('INPUT', 'That table has no rows.');
      return toCsv(rect(rows), { delimiter: DELIMS[p.outDelimiter] });
    },
    examples: [{ input: '<table><tr><th>Name</th><th colspan="2">Contact</th></tr><tr><td><b>Ana</b> &amp; co</td><td>a@x.example</td><td>1,2</td></tr></table>', output: 'Name,Contact,\nAna & co,a@x.example,"1,2"' }, { input: '<p>none</p>', error: 'INPUT' }] }),
];
