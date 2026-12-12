// River Passport: a portable, versioned, inspectable JSON bundle of a River workspace.
// Pure functions (no DOM, no storage) so the format can be tested and read by agents.
//
// {
//   "format": "river-passport", "version": 1, "created": ISO-8601,
//   "favorites": [toolId], "workflows": [{ id, title, input, pipeline, created }],
//   "files": [{ name, mime, kind: "text"|"file", text? , base64? , sha256 }]
// }
// User files appear only when the user explicitly chose to include them.

export const FORMAT = 'river-passport';
export const VERSION = 1;
const MAX_FILES = 200;
export const PASSPORT_MAX = 64 * 1024 * 1024;
const ID = /^[a-z0-9][a-z0-9.-]{1,79}$/;

function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function sha256(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Count JSON-escaped UTF-8 in bounded chunks, keeping surrogate pairs together.
function escapedBytes(text, available) {
  let total = 0;
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 32768, text.length);
    const tail = text.charCodeAt(end - 1);
    const next = text.charCodeAt(end);
    if (tail >= 0xd800 && tail <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) end++;
    total += new Blob([JSON.stringify(text.slice(start, end))]).size - 2;
    if (total > available) break;
    start = end;
  }
  return total;
}

/** items: Canvas items { name, mime, kind, data: string|Blob } */
export async function exportPassport(prefs, items = [], { now = new Date(), maxBytes = PASSPORT_MAX } = {}) {
  const limit = Math.min(maxBytes, PASSPORT_MAX);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid Passport budget.');
  if (items.length > MAX_FILES) throw new Error('Choose 200 kept files or fewer for a Passport.');
  const files = items.map((it) => ({
    name: it.name, mime: it.kind === 'text' ? 'text/plain' : it.mime, kind: it.kind,
    ...(it.kind === 'text' ? { text: '' } : { base64: '' }), sha256: '0'.repeat(64)
  }));
  const bundle = { format: FORMAT, version: VERSION, created: now.toISOString(), generator: 'cyrusalcala.com/freebies/tools',
    favorites: [...prefs.favorites], workflows: prefs.workflows.map(({ id, title, input, pipeline, created }) => ({ id, title, input, pipeline, created })), files };
  const overBudget = () => new Error('This Passport would exceed the export limit. Export without files or remove large kept items.');
  let remaining = limit - new Blob([JSON.stringify(bundle, null, 2)]).size;
  if (remaining < 0) throw overBudget();
  for (const it of items) {
    remaining -= it.kind === 'text' ? escapedBytes(it.data, remaining)
      : 4 * Math.ceil((it.data instanceof Uint8Array ? it.data.byteLength : it.data.size) / 3);
    if (remaining < 0) throw overBudget();
  }
  for (const [i, it] of items.entries()) {
    const bytes = it.kind === 'text' ? new TextEncoder().encode(it.data)
      : it.data instanceof Uint8Array ? it.data : new Uint8Array(await it.data.arrayBuffer());
    if (it.kind === 'text') files[i].text = it.data;
    else files[i].base64 = b64(bytes);
    files[i].sha256 = await sha256(bytes);
  }
  return bundle;
}

/**
 * Validate a Passport. Never trusts the file: unknown keys are dropped, sizes bounded,
 * hashes re-verified, workflow pipelines kept only if they are plain JSON objects.
 * Returns { ok, value, warnings } or { ok:false, error }.
 */
export function parsePassport(text, { knownTools } = {}) {
  let raw;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'This is not a valid JSON file.' }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'This file is not a River Passport.' };
  if (raw.format !== FORMAT) return { ok: false, error: 'This file is not a River Passport.' };
  if (!Number.isInteger(raw.version) || raw.version < 1) return { ok: false, error: 'Unknown Passport version.' };
  if (raw.version > VERSION) return { ok: false, error: `This Passport uses version ${raw.version}; this River supports version ${VERSION}. Update the page and try again.` };
  const warnings = [];
  const favorites = (Array.isArray(raw.favorites) ? raw.favorites : []).filter((x) => typeof x === 'string' && ID.test(x)).slice(0, 200);
  const unknown = knownTools ? favorites.filter((f) => !knownTools.has(f)) : [];
  if (unknown.length) warnings.push(`${unknown.length} favourite tools do not exist in this version and were skipped.`);
  const workflows = [];
  for (const w of (Array.isArray(raw.workflows) ? raw.workflows : []).slice(0, 100)) {
    if (!w || typeof w.id !== 'string' || typeof w.title !== 'string' || typeof w.input !== 'string' || !isPlainTree(w.pipeline, 0)) { warnings.push('A malformed workflow was skipped.'); continue; }
    const tools = [];
    JSON.stringify(w.pipeline, (k, v) => { if (k === 'tool') tools.push(v); return v; });
    if (knownTools && tools.some((t) => !knownTools.has(t))) { warnings.push(`Workflow “${w.title.slice(0, 40)}” uses tools missing from this version and was skipped.`); continue; }
    workflows.push({ id: w.id.slice(0, 60), title: w.title.slice(0, 80), input: w.input.slice(0, 20), pipeline: w.pipeline, created: typeof w.created === 'string' ? w.created.slice(0, 30) : '' });
  }
  const files = [];
  for (const f of (Array.isArray(raw.files) ? raw.files : []).slice(0, MAX_FILES)) {
    if (!f || typeof f.name !== 'string') continue;
    if (f.kind === 'text' && typeof f.text === 'string') files.push({ kind: 'text', name: f.name.slice(0, 120), mime: 'text/plain', text: f.text, sha256: f.sha256 });
    else if (f.kind === 'file' && typeof f.base64 === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(f.base64)) {
      try { files.push({ kind: 'file', name: f.name.slice(0, 120), mime: typeof f.mime === 'string' ? f.mime.slice(0, 100) : 'application/octet-stream', bytes: unb64(f.base64), sha256: f.sha256 }); }
      catch { warnings.push('A damaged file was skipped.'); }
    } else warnings.push('An unreadable file entry was skipped.');
  }
  return { ok: true, value: { version: raw.version, created: typeof raw.created === 'string' ? raw.created.slice(0, 30) : '', favorites: favorites.filter((f) => !unknown.includes(f)), workflows, files }, warnings };
}

/** Verify file hashes asynchronously (import UI calls this before accepting files).
 *  Fail-closed: a file without a well-formed SHA-256 cannot be verified and is reported. */
export async function verifyFiles(files) {
  const bad = [];
  for (const f of files) {
    const bytes = f.kind === 'text' ? new TextEncoder().encode(f.text) : f.bytes;
    if (typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256) || f.sha256 !== await sha256(bytes)) bad.push(f.name);
  }
  return bad;
}

function isPlainTree(v, depth) {
  if (depth > 12) return false;
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return true;
  if (Array.isArray(v)) return v.length <= 64 && v.every((x) => isPlainTree(x, depth + 1));
  if (typeof v !== 'object') return false;
  const keys = Object.keys(v);
  if (keys.length > 32 || keys.some((k) => k === '__proto__' || k === 'constructor' || k === 'prototype')) return false;
  return keys.every((k) => isPlainTree(v[k], depth + 1));
}
