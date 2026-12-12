// River Passport format and River Compass scoring properties.
import test from 'node:test';
import assert from 'node:assert/strict';
import { exportPassport, parsePassport, verifyFiles, FORMAT, VERSION } from '../../../src/freebies/tools/public/passport.mjs';
import { FACTORS, DEFAULT_WEIGHTS, score, rank, passes, factorsOf, explain, sanitizeWeights } from '../../../src/freebies/tools/public/compass-score.mjs';
import { materialDiff, freshnessOf } from '../../../scripts/compass-data.mjs';

function prng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------ Passport
const prefs = { favorites: ['text.trim-lines', 'image.resize'], workflows: [{ id: 'mine', title: 'Mine', input: 'text', pipeline: { seq: [{ tool: 'text.trim-lines' }] }, created: '2026-12-05' }] };
const items = [{ kind: 'text', name: 'note.txt', data: 'héllo' }, { kind: 'file', name: 'a.bin', mime: 'application/octet-stream', data: new Uint8Array([0, 1, 2, 255]) }];

test('Passport round-trips favourites, workflows and files with verified hashes', async () => {
  const doc = await exportPassport(prefs, items, { now: new Date('2026-12-05T00:00:00Z') });
  assert.equal(doc.format, FORMAT); assert.equal(doc.version, VERSION);
  const r = parsePassport(JSON.stringify(doc), { knownTools: new Set(['text.trim-lines', 'image.resize']) });
  assert.ok(r.ok); assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.value.favorites, prefs.favorites);
  assert.deepEqual(r.value.workflows, prefs.workflows);
  assert.equal(r.value.files[0].text, 'héllo');
  assert.deepEqual([...r.value.files[1].bytes], [0, 1, 2, 255]);
  assert.deepEqual(await verifyFiles(r.value.files), []);
});

test('Passport checks the exact serialized UTF-8 budget before reading any binary files', async () => {
  const now = new Date('2026-12-05Z');
  const text = 'a'.repeat(32767) + '🌊京都\n"\\' + String.fromCharCode(0xd800);
  const binary = new Blob([new Uint8Array(40)]);
  const mixed = [{ kind: 'file', name: 'first', mime: 'image/png', data: binary }, { kind: 'text', name: '京都', data: text }];
  const bundle = await exportPassport(prefs, mixed, { now });
  const exact = Buffer.byteLength(JSON.stringify(bundle, null, 2));
  assert.deepEqual(await exportPassport(prefs, mixed, { now, maxBytes: exact }), bundle);
  binary.arrayBuffer = () => assert.fail('over-budget batch read a binary payload');
  await assert.rejects(exportPassport(prefs, mixed, { now, maxBytes: exact - 1 }), /export limit/);
});

test('Passport detects tampered files and skips unknown tools', async () => {
  const doc = await exportPassport(prefs, items);
  doc.files[0].text = 'tampered';
  doc.favorites.push('gone.tool');
  const r = parsePassport(JSON.stringify(doc), { knownTools: new Set(['text.trim-lines', 'image.resize']) });
  assert.ok(r.ok);
  assert.deepEqual(r.value.favorites, prefs.favorites);
  assert.ok(r.warnings.some((w) => /do not exist/.test(w)));
  assert.deepEqual(await verifyFiles(r.value.files), ['note.txt']);
});

test('Passport treats files without a well-formed hash as unverifiable', async () => {
  const doc = await exportPassport(prefs, items);
  delete doc.files[0].sha256;
  const r = parsePassport(JSON.stringify(doc), { knownTools: new Set(['text.trim-lines', 'image.resize']) });
  assert.ok(r.ok);
  assert.deepEqual(await verifyFiles(r.value.files), ['note.txt']);
  assert.deepEqual(await verifyFiles([{ kind: 'text', name: 'a', text: 'x', sha256: 'ZZ' }]), ['a']);
});

test('Passport rejects hostile or foreign input without throwing', () => {
  const hostile = [
    'not json', '[]', 'null', '{"format":"other","version":1}', '{"format":"river-passport","version":99}', '{"format":"river-passport","version":"1"}',
    JSON.stringify({ format: FORMAT, version: 1, workflows: [{ id: 'x', title: 'x', input: 'text', pipeline: JSON.parse('{"__proto__":{"polluted":1}}') }] }),
    JSON.stringify({ format: FORMAT, version: 1, workflows: [{ id: 'x', title: 'x', input: 'text', pipeline: { constructor: { prototype: { polluted: 1 } } } }] }),
    JSON.stringify({ format: FORMAT, version: 1, files: [{ name: 'x', kind: 'file', base64: '!!!' }], favorites: ['<script>', 'A'.repeat(500)] }),
    JSON.stringify({ format: FORMAT, version: 1, workflows: [{ id: 'deep', title: 'deep', input: 'text', pipeline: Array.from({ length: 40 }).reduce((n) => ({ seq: [n] }), { tool: 'a.b' }) }] }),
  ];
  for (const h of hostile) {
    const r = parsePassport(h);
    if (r.ok) { assert.equal(r.value.workflows.length, 0, h.slice(0, 60)); assert.equal(r.value.favorites.length, 0); assert.equal(r.value.files.length, 0); }
  }
  assert.equal({}.polluted, undefined);
  assert.equal(parsePassport('{"format":"river-passport","version":99}').ok, false);
});

// ------------------------------------------------------------------ Compass
const rnd = prng(7);
const randFactors = () => Object.fromEntries(FACTORS.map((f) => [f.id, rnd() < 0.15 ? null : Math.round(rnd() * 100) / 100]));
const randWeights = () => Object.fromEntries(FACTORS.map((f) => [f.id, Math.floor(rnd() * 6)]));

test('score is bounded in [0, 1]', () => {
  for (let i = 0; i < 500; i++) { const s = score(randFactors(), randWeights()); assert.ok(s >= 0 && s <= 1 + 1e-12, String(s)); }
  assert.equal(score(randFactors(), Object.fromEntries(FACTORS.map((f) => [f.id, 0]))), 0);
});

test('score is monotone: raising one factor never lowers the score', () => {
  for (let i = 0; i < 500; i++) {
    const f = randFactors(), w = randWeights();
    const k = FACTORS[Math.floor(rnd() * FACTORS.length)].id;
    const higher = { ...f, [k]: Math.min(1, (f[k] ?? 0) + rnd()) };
    assert.ok(score(higher, w) >= score(f, w) - 1e-12);
  }
});

test('unknown evidence never helps: null scores like 0', () => {
  for (let i = 0; i < 200; i++) {
    const f = randFactors(), w = randWeights();
    const zeroed = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v ?? 0]));
    assert.equal(score(f, w), score(zeroed, w));
  }
});

test('score is invariant under positive scaling of weights (within the 0–5 slider range)', () => {
  for (let i = 0; i < 200; i++) {
    const f = randFactors();
    const w = Object.fromEntries(FACTORS.map((x) => [x.id, Math.floor(rnd() * 3)]));
    const w2 = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v * 2]));
    assert.ok(Math.abs(score(f, w) - score(f, w2)) < 1e-12);
  }
});

test('weights are sanitised to 0–5 and invalid values fall back to defaults', () => {
  const s = sanitizeWeights({ cost: 99, friction: -3, device: 'x', __proto__: { rights: 5 } });
  assert.equal(s.cost, 5); assert.equal(s.friction, 0); assert.equal(s.device, DEFAULT_WEIGHTS.device); assert.equal(s.rights, DEFAULT_WEIGHTS.rights);
});

const item = (slug, factors, extra = {}) => ({ slug, title: slug, journeys: ['build'], terms: slug + ' tool', factors, commercial_use: 'allowed', phone_friendly: true, gpu_required: false, ...extra });

test('filters only remove items and never reorder the remainder', () => {
  const items = Array.from({ length: 60 }, (_, i) => item('r' + i, randFactors(), { commercial_use: rnd() < 0.5 ? 'allowed' : null, phone_friendly: rnd() < 0.5, gpu_required: rnd() < 0.3 }));
  const all = rank(items, { weights: DEFAULT_WEIGHTS }).map((x) => x.slug);
  for (const req of [{ commercial: true }, { phone: true }, { noGpu: true }, { noAccount: true }, { open: true }, { commercial: true, phone: true }]) {
    const filtered = rank(items, { weights: DEFAULT_WEIGHTS, req }).map((x) => x.slug);
    assert.deepEqual(filtered, all.filter((s) => filtered.includes(s)), JSON.stringify(req));
    for (const s of filtered) assert.ok(passes(items.find((x) => x.slug === s), req));
  }
});

test('ranking is deterministic and ties keep catalog order', () => {
  const same = { cost: 1, friction: 1, device: 1, rights: 1, openness: 1, confidence: 1, freshness: 1, usefulness: 1 };
  const out = rank([item('b', same), item('a', same), item('c', { ...same, cost: 0 })], {}).map((x) => x.slug);
  assert.deepEqual(out, ['b', 'a', 'c']);
});

test('factors come only from published evidence; missing evidence is null', () => {
  const f = factorsOf({}, '2026-12-04T00:00:00Z');
  for (const k of Object.keys(f)) assert.equal(f[k], null, k);
  const full = factorsOf({ access: { class: 'osi_open_source', registration_required: false, account_required: false }, license: { commercial_use: 'allowed' }, requirements: { phone_friendly: true, gpu_required: false }, verification: { level: 'source_verified', last_verified_at: '2026-12-01T00:00:00Z' }, rank: { score: 80 } }, '2026-12-04T00:00:00Z');
  assert.deepEqual(full, { cost: 1, friction: 1, device: 1, rights: 1, openness: 1, confidence: 1, freshness: 1, usefulness: 0.8 });
  assert.match(explain(item('x', f), DEFAULT_WEIGHTS), /^Unknown:/);
});

// ------------------------------------------------------------------ Signal
test('material diff reports only changed free-terms fields', () => {
  const a = { access: { class: 'freemium', limits: '10/day', upsell: null }, license: { spdx: 'MIT', commercial_use: 'allowed' } };
  const b = { access: { class: 'freemium', limits: '5/day', upsell: null }, license: { spdx: 'MIT', commercial_use: 'restricted' }, summary: 'changed copy is not material' };
  assert.deepEqual(materialDiff(a, b).map((d) => d.field), ['access.limits', 'license.commercial_use']);
  assert.deepEqual(materialDiff(a, structuredClone(a)), []);
});

test('freshness buckets are measured against the catalog build date', () => {
  const asOf = '2026-12-04T00:00:00Z';
  assert.deepEqual(freshnessOf('2026-12-01T00:00:00Z', asOf), { state: 'fresh', days: 3 });
  assert.equal(freshnessOf('2026-10-01T00:00:00Z', asOf).state, 'due');
  assert.equal(freshnessOf('2026-01-01T00:00:00Z', asOf).state, 'stale');
  assert.deepEqual(freshnessOf(null, asOf), { state: 'unknown', days: null });
});
