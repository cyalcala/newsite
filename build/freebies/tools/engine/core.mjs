// River Tools core: typed values, capability contracts, parameters and structured failure.
// Pure module: no DOM, no network, no storage. Runs unchanged in Node (tests, build) and
// in browser workers. See docs/freebies/river-next/platform.md for the contract.

export const CONTRACT_VERSION = 1;

/** Port types. Lists are written `T[]`. `none` means the tool generates its output. */
export const BASE_TYPES = Object.freeze(['none', 'text', 'file', 'image', 'pdf', 'audio']);

/** Permissions a tool may declare. There is deliberately no network permission. */
export const PERMISSIONS = Object.freeze([
  'read-selected-files', // reads bytes the user explicitly chose
  'local-memory',        // holds data in page/worker memory only
  'crypto-random',       // uses crypto.getRandomValues (output is not reproducible)
  'clock',               // reads the current time
  'canvas',              // decodes/encodes images with the browser canvas
  'audio-decode',        // decodes audio with the browser Web Audio API
]);

export const RUNTIMES = Object.freeze(['any', 'worker-canvas', 'window-audio']);
export const PARAM_KINDS = Object.freeze(['int', 'number', 'enum', 'bool', 'string', 'textarea']);

/** Default per-tool limits; tools may only tighten them. */
export const DEFAULT_LIMITS = Object.freeze({
  maxInputBytes: 64 * 1024 * 1024,
  maxItems: 50,
  maxOutputBytes: 128 * 1024 * 1024,
  timeoutMs: 120000,
});

export class RiverError extends Error {
  constructor(code, message, detail) {
    super(message);
    this.name = 'RiverError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
  toJSON() { return { code: this.code, message: this.message, ...(this.detail !== undefined ? { detail: this.detail } : {}) }; }
}

export function fail(code, message, detail) { throw new RiverError(code, message, detail); }

/** Convert any thrown value into a plain structured failure (never leaks stack traces). */
export function toFailure(error, path) {
  if (error instanceof RiverError) return { code: error.code, message: error.message, ...(path ? { path } : {}) };
  if (error && error.name === 'AbortError') return { code: 'CANCELLED', message: 'Cancelled.', ...(path ? { path } : {}) };
  return { code: 'INTERNAL', message: 'The tool could not finish this input. Check the input and try again.', ...(path ? { path } : {}) };
}

export const ok = (value) => ({ ok: true, value });
export const err = (failure) => ({ ok: false, error: failure });

// ---------------------------------------------------------------------------------------
// Types and subtyping. `image`, `pdf` and `audio` are refinements of `file`; lists are
// covariant. The relation is a preorder (reflexive, transitive) — see formal/lean
// RiverMath/Compose.lean and tests/unit/tools/compose.test.mjs.

export function isType(t) {
  if (typeof t !== 'string') return false;
  const base = t.endsWith('[]') ? t.slice(0, -2) : t;
  return BASE_TYPES.includes(base) && base !== 'none' || t === 'none';
}

export function isSubtype(a, b) {
  if (!isType(a) || !isType(b)) return false;
  if (a === b) return true;
  const la = a.endsWith('[]'), lb = b.endsWith('[]');
  if (la !== lb) return false;
  if (la) return isSubtype(a.slice(0, -2), b.slice(0, -2));
  return b === 'file' && (a === 'image' || a === 'pdf' || a === 'audio');
}

const IMAGE_MIME = /^image\/(png|jpeg|webp|gif|bmp|avif)$/;

/** Classify bytes by signature (never by file name alone). */
export function sniff(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(0);
  const at = (i, ...xs) => xs.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: 'image', mime: 'image/png' };
  if (at(0, 0xff, 0xd8, 0xff)) return { type: 'image', mime: 'image/jpeg' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { type: 'image', mime: 'image/webp' };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { type: 'image', mime: 'image/gif' };
  if (at(0, 0x42, 0x4d) && b.length > 26) return { type: 'image', mime: 'image/bmp' };
  if (at(4, 0x66, 0x74, 0x79, 0x70) && (at(8, 0x61, 0x76, 0x69, 0x66) || at(8, 0x61, 0x76, 0x69, 0x73))) return { type: 'image', mime: 'image/avif' };
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return { type: 'pdf', mime: 'application/pdf' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x41, 0x56, 0x45)) return { type: 'audio', mime: 'audio/wav' };
  if (at(0, 0x49, 0x44, 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && b.length > 4)) return { type: 'audio', mime: 'audio/mpeg' };
  if (at(0, 0x4f, 0x67, 0x67, 0x53)) return { type: 'audio', mime: 'audio/ogg' };
  if (at(0, 0x66, 0x4c, 0x61, 0x43)) return { type: 'audio', mime: 'audio/flac' };
  if (at(4, 0x66, 0x74, 0x79, 0x70) && (at(8, 0x4d, 0x34, 0x41) )) return { type: 'audio', mime: 'audio/mp4' };
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) return { type: 'file', mime: 'application/zip' };
  if (looksLikeText(b)) return { type: 'text', mime: 'text/plain' };
  return { type: 'file', mime: 'application/octet-stream' };
}

function looksLikeText(b) {
  if (b.length === 0) return true;
  const n = Math.min(b.length, 4096);
  try { new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, n === b.length ? n : backToBoundary(b, n))); } catch { return false; }
  for (let i = 0; i < n; i++) { const c = b[i]; if (c === 0 || (c < 9) || (c > 13 && c < 32 && c !== 27)) return false; }
  return true;
}
function backToBoundary(b, n) { let i = n; while (i > 0 && (b[i] & 0xc0) === 0x80) i--; return i; }

/** Construct a binary value. */
export function file(name, mime, bytes) {
  if (!(bytes instanceof Uint8Array)) fail('TYPE', 'Expected file bytes.');
  return { name: safeName(name), mime: String(mime || 'application/octet-stream'), bytes };
}

/** Normalise a download name: no path separators, control characters or reserved names. */
export function safeName(name, fallback = 'river-output') {
  let s = String(name || '').normalize('NFC').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, '-').replace(/^[.\s-]+/, '').trim();
  if (s.length > 120) { const dot = s.lastIndexOf('.'); s = dot > 0 && s.length - dot <= 10 ? s.slice(0, 110) + s.slice(dot) : s.slice(0, 120); }
  if (!s || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) s = fallback;
  return s;
}

export function renameExt(name, ext) {
  const base = String(name || 'river-output').replace(/\.[A-Za-z0-9]{1,8}$/, '');
  return safeName(base + '.' + ext);
}

/** Runtime value check against a port type. */
export function conforms(value, type) {
  if (type === 'none') return value === undefined || value === null || value === '';
  if (type === 'text') return typeof value === 'string';
  if (type.endsWith('[]')) return Array.isArray(value) && value.every((v) => conforms(v, type.slice(0, -2)));
  if (!value || !(value.bytes instanceof Uint8Array)) return false;
  if (type === 'file') return true;
  const kind = sniff(value.bytes).type;
  if (type === 'image') return kind === 'image' || IMAGE_MIME.test(value.mime);
  return kind === type;
}

export function byteSize(value) {
  if (value == null) return 0;
  if (typeof value === 'string') return new TextEncoder().encode(value).length;
  if (Array.isArray(value)) return value.reduce((n, v) => n + byteSize(v), 0);
  if (value.bytes instanceof Uint8Array) return value.bytes.length;
  return 0;
}

// ---------------------------------------------------------------------------------------
// Parameters

/** Validate and coerce raw (string or typed) parameter values against a schema. */
export function coerceParams(schema, raw = {}) {
  const out = {};
  const source = raw && typeof raw === 'object' ? raw : {};
  for (const p of schema || []) {
    const has = Object.prototype.hasOwnProperty.call(source, p.id) && source[p.id] !== '' && source[p.id] != null;
    let v = has ? source[p.id] : p.default;
    switch (p.kind) {
      case 'int': case 'number': {
        const n = typeof v === 'number' ? v : Number(String(v).trim());
        if (!Number.isFinite(n)) fail('PARAM', `${p.label} must be a number.`, { param: p.id });
        if (p.kind === 'int' && !Number.isInteger(n)) fail('PARAM', `${p.label} must be a whole number.`, { param: p.id });
        if (p.min !== undefined && n < p.min) fail('PARAM', `${p.label} must be at least ${p.min}.`, { param: p.id });
        if (p.max !== undefined && n > p.max) fail('PARAM', `${p.label} must be at most ${p.max}.`, { param: p.id });
        v = n; break;
      }
      case 'bool': v = v === true || v === 'true' || v === 'on' || v === '1'; break;
      case 'enum': {
        const values = p.options.map((o) => o.value);
        if (!values.includes(String(v))) fail('PARAM', `Choose a valid option for ${p.label}.`, { param: p.id });
        v = String(v); break;
      }
      case 'string': case 'textarea': {
        v = v == null ? '' : String(v);
        const max = p.maxLength ?? (p.kind === 'string' ? 2000 : 2_000_000);
        if (v.length > max) fail('PARAM', `${p.label} is longer than ${max} characters.`, { param: p.id });
        if (p.required && !v) fail('PARAM', `${p.label} is required.`, { param: p.id });
        break;
      }
      default: fail('CONTRACT', `Unknown parameter kind ${p.kind}.`);
    }
    out[p.id] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// Contracts

const ID_RE = /^[a-z][a-z0-9]*(?:\.[a-z0-9][a-z0-9-]*)+$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Validate a capability contract. Throws a CONTRACT RiverError with every problem found. */
export function validateContract(t) {
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };
  need(t && typeof t === 'object', 'contract must be an object');
  if (!problems.length) {
    need(ID_RE.test(t.id || ''), `id "${t.id}" must look like domain.name`);
    need(Number.isInteger(t.version) && t.version >= 1, `${t.id}: version must be a positive integer`);
    need(SLUG_RE.test(t.slug || ''), `${t.id}: slug must be kebab-case`);
    need(typeof t.title === 'string' && t.title.length >= 3 && t.title.length <= 60, `${t.id}: title 3-60 chars`);
    need(typeof t.summary === 'string' && t.summary.length >= 20 && t.summary.length <= 200, `${t.id}: summary 20-200 chars`);
    need(typeof t.category === 'string' && t.category.length > 0, `${t.id}: category required`);
    need(isType(t.input), `${t.id}: invalid input type ${t.input}`);
    need(isType(t.output) && t.output !== 'none', `${t.id}: invalid output type ${t.output}`);
    need(Array.isArray(t.permissions) && t.permissions.every((p) => PERMISSIONS.includes(p)), `${t.id}: unknown permission`);
    need(typeof t.deterministic === 'boolean', `${t.id}: deterministic flag required`);
    need(RUNTIMES.includes(t.runtime || 'any'), `${t.id}: unknown runtime`);
    need(typeof t.run === 'function', `${t.id}: run() required`);
    if (!['none', 'text'].includes(String(t.input).replace(/\[\]$/, ''))) need(t.permissions?.includes('read-selected-files'), `${t.id}: file input requires read-selected-files`);
    if (t.permissions?.includes('crypto-random') || t.permissions?.includes('clock')) need(t.deterministic === false, `${t.id}: random/clock tools cannot be deterministic`);
    if (t.runtime === 'worker-canvas') need(t.permissions?.includes('canvas'), `${t.id}: canvas runtime requires canvas permission`);
    if (t.runtime === 'window-audio') need(t.permissions?.includes('audio-decode'), `${t.id}: audio runtime requires audio-decode permission`);
    for (const p of t.params || []) {
      need(/^[a-z][a-zA-Z0-9]*$/.test(p.id || ''), `${t.id}: bad param id ${p.id}`);
      need(PARAM_KINDS.includes(p.kind), `${t.id}.${p.id}: bad kind ${p.kind}`);
      need(typeof p.label === 'string' && p.label.length > 0, `${t.id}.${p.id}: label required`);
      if (p.kind === 'enum') need(Array.isArray(p.options) && p.options.length > 0 && p.options.some((o) => o.value === p.default), `${t.id}.${p.id}: enum needs options including default`);
      if (p.kind === 'int' || p.kind === 'number') need(typeof p.default === 'number', `${t.id}.${p.id}: numeric default required`);
    }
    for (const [k, v] of Object.entries(t.limits || {})) need(k in DEFAULT_LIMITS && Number.isFinite(v) && v > 0 && v <= DEFAULT_LIMITS[k], `${t.id}: limit ${k} must tighten the default`);
    const pureFileTool = t.runtime === 'any' || !t.runtime;
    if (pureFileTool) need(Array.isArray(t.examples) && t.examples.length > 0, `${t.id}: at least one executable example is required`);
  }
  if (problems.length) throw new RiverError('CONTRACT', problems.join('; '), problems);
  return true;
}

/** Freeze a contract and attach resolved defaults. */
export function defineTool(t) {
  const contract = { runtime: 'any', params: [], limits: {}, tags: [], ...t };
  validateContract(contract);
  contract.limits = Object.freeze({ ...DEFAULT_LIMITS, ...contract.limits });
  return Object.freeze(contract);
}

/** Public, serialisable part of a contract (for manifests and agents). */
export function describe(t, module) {
  return {
    id: t.id, version: t.version, slug: t.slug, title: t.title, summary: t.summary,
    category: t.category, tags: t.tags, input: t.input, output: t.output,
    accept: t.accept || null,
    params: t.params.map(({ id, label, kind, min, max, step, default: d, options, help, maxLength, required }) =>
      ({ id, label, kind, ...(min !== undefined && { min }), ...(max !== undefined && { max }), ...(step !== undefined && { step }),
        default: d, ...(options && { options }), ...(help && { help }), ...(maxLength && { maxLength }), ...(required && { required }) })),
    permissions: t.permissions, network: false, deterministic: t.deterministic, runtime: t.runtime,
    limits: t.limits, module, errors: ['PARAM', 'INPUT', 'LIMIT', 'TIMEOUT', 'CANCELLED', 'UNSUPPORTED', 'INTERNAL'],
    verified: t.runtime === 'any' ? 'executable examples in tests/unit/tools/examples.test.mjs' : 'browser test in tests/e2e/river-tools.spec.mjs',
  };
}

/**
 * Execute one tool on one input with limits, cancellation and output checks.
 * Pure tools stay pure: effects (files, storage, downloads) belong to the caller.
 */
export async function execute(tool, input, rawParams, { signal, onProgress } = {}) {
  if (signal?.aborted) fail('CANCELLED', 'Cancelled.');
  if (!conforms(input, tool.input)) fail('INPUT', inputMessage(tool.input));
  if (Array.isArray(input) && input.length > tool.limits.maxItems) fail('LIMIT', `Choose at most ${tool.limits.maxItems} items.`);
  if (byteSize(input) > tool.limits.maxInputBytes) fail('LIMIT', `Input is larger than ${formatBytes(tool.limits.maxInputBytes)}.`);
  const params = coerceParams(tool.params, rawParams);
  const ctx = { signal, progress: (f) => onProgress?.(Math.max(0, Math.min(1, Number(f) || 0))), check() { if (signal?.aborted) fail('CANCELLED', 'Cancelled.'); } };
  const output = await tool.run(input, params, ctx);
  if (signal?.aborted) fail('CANCELLED', 'Cancelled.');
  if (!conforms(output, tool.output)) fail('INTERNAL', `${tool.title} produced an unexpected result.`);
  if (byteSize(output) > tool.limits.maxOutputBytes) fail('LIMIT', 'The result is larger than this tool allows.');
  return output;
}

function inputMessage(type) {
  return ({ text: 'Enter some text.', image: 'Choose an image (PNG, JPEG, WebP or GIF).', pdf: 'Choose a PDF file.', audio: 'Choose an audio file.',
    file: 'Choose a file.', 'image[]': 'Choose one or more images.', 'pdf[]': 'Choose one or more PDF files.', 'file[]': 'Choose one or more files.',
    'text[]': 'Provide one or more texts.', none: 'This tool takes no input.' })[type] || 'Unsupported input.';
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return 'Unknown';
  const u = ['bytes', 'KiB', 'MiB', 'GiB'];
  let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return (i === 0 ? String(v) : v.toFixed(v < 10 ? 2 : 1)) + ' ' + u[i];
}

// Shared text helpers for ops modules.
export const utf8 = { encode: (s) => new TextEncoder().encode(s), decode: (b) => new TextDecoder('utf-8').decode(b) };
export function lines(s) { return String(s).split(/\r\n|\n|\r/); }
export function requireText(s, max = 20_000_000) {
  if (typeof s !== 'string') fail('INPUT', 'Enter some text.');
  if (s.length > max) fail('LIMIT', 'Text is too long for this tool.');
  return s;
}
