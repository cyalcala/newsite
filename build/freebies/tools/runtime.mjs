// Effectful edge of River Tools: workers, timeouts, cancellation, local storage, downloads.
// Pure computation lives in engine/; this module only moves data between the user and it.
import { execute, toFailure, RiverError } from './engine/core.mjs';

const BASE = new URL('./', import.meta.url);

/** Run a tool described by a manifest entry. Resolves { ok, value } or { ok:false, error }. */
export function runTool(desc, input, params, { signal, onProgress } = {}) {
  if (desc.runtime === 'window-audio') return runInWindow(desc, input, params, { signal, onProgress });
  return new Promise((resolve) => {
    let worker;
    try { worker = new Worker(new URL('worker.mjs', BASE), { type: 'module', name: 'river-tool' }); }
    catch { resolve({ ok: false, error: { code: 'UNSUPPORTED', message: 'This browser cannot start background workers. Try a current Chrome, Edge, Firefox or Safari.' } }); return; }
    let settled = false;
    const finish = (result) => { if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); worker.terminate(); resolve(result); };
    const onAbort = () => finish({ ok: false, error: { code: 'CANCELLED', message: 'Cancelled. Nothing was saved.' } });
    const timer = setTimeout(() => finish({ ok: false, error: { code: 'TIMEOUT', message: `Stopped after ${Math.round(desc.limits.timeoutMs / 1000)} seconds. Try a smaller input.` } }), desc.limits.timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) { onAbort(); return; }
    worker.onmessage = (e) => { if ('progress' in e.data) onProgress?.(e.data.progress); else finish(e.data); };
    worker.onerror = (e) => { e.preventDefault?.(); finish({ ok: false, error: { code: 'UNSUPPORTED', message: 'This browser could not run the tool. Try a current browser version.' } }); };
    worker.onmessageerror = () => finish({ ok: false, error: { code: 'INTERNAL', message: 'The result could not be transferred.' } });
    worker.postMessage({ module: desc.module, toolId: desc.id, input, params });
  });
}

async function runInWindow(desc, input, params, { signal, onProgress }) {
  try {
    const { tools } = await import(new URL(`engine/ops/${desc.module}.mjs`, BASE).href);
    const tool = tools.find((t) => t.id === desc.id);
    if (!tool) throw new RiverError('UNKNOWN_TOOL', 'This tool is not available in this build.');
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new RiverError('TIMEOUT', 'Stopped: the tool took too long.')), desc.limits.timeoutMs); });
    const value = await Promise.race([execute(tool, input, params, { signal, onProgress }), timeout]).finally(() => clearTimeout(timer));
    return { ok: true, value };
  } catch (error) { return { ok: false, error: toFailure(error) }; }
}

/** Contracts usable by compose.run(): same shape, run() delegated to a worker. */
export function remoteLookup(manifest, { signal } = {}) {
  const map = new Map(manifest.tools.map((d) => [d.id, Object.freeze({ ...d, run: async (input, params) => {
    const r = await runTool(d, input, params, { signal });
    if (!r.ok) throw new RiverError(r.error.code, r.error.message);
    return r.value;
  } })]));
  return (id) => map.get(id);
}

let manifestPromise;
export function loadManifest() {
  manifestPromise ??= fetch(new URL('manifest.json', BASE), { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error('manifest'); return r.json(); });
  return manifestPromise;
}

// ------------------------------------------------------------------ preferences (small)
const PREFS_KEY = 'river.tools.v1';
export const prefs = {
  read() {
    try { const v = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); return sanitizePrefs(v); } catch { return sanitizePrefs({}); }
  },
  write(v) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(sanitizePrefs(v))); return true; } catch { return false; } },
  update(fn) { const v = prefs.read(); fn(v); return prefs.write(v); },
};
export function sanitizePrefs(v) {
  const ids = (a, n) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && /^[a-z0-9.-]{3,80}$/.test(x)) : []).slice(0, n);
  const workflows = (Array.isArray(v?.workflows) ? v.workflows : []).filter((w) => w && typeof w.id === 'string' && typeof w.title === 'string' && w.pipeline && typeof w.input === 'string')
    .slice(0, 100).map((w) => ({ id: w.id.slice(0, 60), title: w.title.slice(0, 80), input: w.input.slice(0, 20), pipeline: w.pipeline, created: typeof w.created === 'string' ? w.created.slice(0, 30) : '' }));
  return { version: 1, favorites: ids(v?.favorites, 200), recent: ids(v?.recent, 30), workflows };
}

// ------------------------------------------------------------------ Canvas (IndexedDB)
const DB = 'river-canvas', STORE = 'items';
export const CANVAS_BUDGET = 512 * 1024 * 1024;
function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) { reject(new RiverError('UNSUPPORTED', 'This browser does not offer local storage for files.')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new RiverError('UNSUPPORTED', 'Local storage is unavailable (private browsing may block it).'));
  });
}
async function tx(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    let result;
    Promise.resolve(fn(store)).then((r) => { result = r; });
    t.oncomplete = () => { db.close(); resolve(result); };
    t.onerror = t.onabort = () => { db.close(); reject(new RiverError('STORAGE', t.error?.name === 'QuotaExceededError' ? 'Your browser storage is full. Remove kept items and try again.' : 'Could not use local storage.')); };
  });
}
const req2p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const canvas = {
  async list() { return tx('readonly', (s) => req2p(s.getAll())).then((items) => items.filter((i) => !i.handoff).sort((a, b) => b.created.localeCompare(a.created))); },
  async get(id) { return tx('readonly', (s) => req2p(s.get(id))); },
  async remove(id) { return tx('readwrite', (s) => req2p(s.delete(id))); },
  async clear() { return tx('readwrite', (s) => req2p(s.clear())); },
  async usage() { const items = await tx('readonly', (s) => req2p(s.getAll())); return items.reduce((n, i) => n + (i.size || 0), 0); },
  /** Store a value (string or {name,mime,bytes}) — only ever called from an explicit user action. */
  async put(value, { origin = '', handoff = false, name } = {}) {
    const isText = typeof value === 'string';
    const size = isText ? new Blob([value]).size : value.bytes.byteLength;
    const used = await canvas.usage();
    if (used + size > CANVAS_BUDGET) throw new RiverError('LIMIT', 'Canvas is limited to 512 MiB. Remove kept items first.');
    const item = { id: (crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2)), created: new Date().toISOString(), origin, handoff,
      kind: isText ? 'text' : 'file', name: name || (isText ? 'Text result' : value.name), mime: isText ? 'text/plain' : value.mime, size,
      data: isText ? value : new Blob([value.bytes], { type: value.mime }) };
    await tx('readwrite', (s) => req2p(s.put(item)));
    return item.id;
  },
  /** Read an item back as a tool value. */
  async load(id) {
    const item = await canvas.get(id);
    if (!item) return null;
    if (item.handoff) await canvas.remove(id);
    if (item.kind === 'text') return item.data;
    return { name: item.name, mime: item.mime, bytes: new Uint8Array(await item.data.arrayBuffer()) };
  },
  async sweepHandoffs() { const all = await tx('readonly', (s) => req2p(s.getAll())); for (const i of all) if (i.handoff && Date.now() - Date.parse(i.created) > 3600e3) await canvas.remove(i.id); },
};

// ------------------------------------------------------------------ downloads
export function download(value, fallbackName = 'river-result.txt') {
  const blob = typeof value === 'string' ? new Blob([value], { type: 'text/plain;charset=utf-8' }) : new Blob([value.bytes], { type: value.mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = typeof value === 'string' ? fallbackName : value.name; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function readFiles(fileList) {
  return Promise.all([...fileList].map(async (f) => ({ name: f.name, mime: f.type || 'application/octet-stream', bytes: new Uint8Array(await f.arrayBuffer()) })));
}
