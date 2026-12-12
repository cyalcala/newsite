// Properties of the River composition algebra (engine/compose.mjs) and type system (core.mjs).
// Uses synthetic contracts so the algebra is tested independently of individual tools, plus
// the real registry to prove every published workflow typechecks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSubtype, isType, BASE_TYPES, defineTool, validateContract, fail } from '../../../src/freebies/tools/engine/core.mjs';
import { typecheck, join, run, holds, mapBounded, inferType, LIMITS } from '../../../src/freebies/tools/engine/compose.mjs';
import { loadRegistry } from '../../../src/freebies/tools/engine/ops/index.mjs';

const TYPES = [...BASE_TYPES, ...BASE_TYPES.filter((t) => t !== 'none').map((t) => t + '[]')];

// Deterministic PRNG (mulberry32) so property tests are reproducible.
function prng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test('subtyping is a preorder (reflexive, transitive) and antisymmetric on the type universe', () => {
  for (const a of TYPES) {
    assert.ok(isType(a));
    assert.ok(isSubtype(a, a), `${a} <: ${a}`);
    for (const b of TYPES) for (const c of TYPES) if (isSubtype(a, b) && isSubtype(b, c)) assert.ok(isSubtype(a, c), `${a} <: ${b} <: ${c}`);
    for (const b of TYPES) if (a !== b && isSubtype(a, b)) assert.ok(!isSubtype(b, a), `antisymmetry ${a} ${b}`);
  }
  assert.ok(isSubtype('image', 'file') && isSubtype('pdf[]', 'file[]'));
  assert.ok(!isSubtype('file', 'image') && !isSubtype('image', 'image[]') && !isSubtype('text', 'file'));
  for (const bad of ['none[]', 'image[][]', 'video', '', null, 3]) assert.ok(!isType(bad));
});

test('join is a least upper bound when it exists', () => {
  for (const a of TYPES) for (const b of TYPES) {
    const j = join([a, b]);
    if (j === null) { for (const u of TYPES) assert.ok(!(isSubtype(a, u) && isSubtype(b, u)), `${a} ⊔ ${b} missing but ${u} bounds both`); continue; }
    assert.ok(isSubtype(a, j) && isSubtype(b, j), `${j} bounds ${a}, ${b}`);
    for (const u of TYPES) if (isSubtype(a, u) && isSubtype(b, u)) assert.ok(isSubtype(j, u), `${j} least below ${u}`);
    assert.equal(join([b, a]), j, 'commutative');
  }
});

// Synthetic contracts: f: text->text, img: image->image, toPdf: image[]->pdf, any: file->text, gen: none->text.
const mk = (id, input, output, run, extra = {}) => defineTool({ version: 1, permissions: [], deterministic: true, id: 'syn.' + id, slug: 'syn-' + id, title: id, summary: 'Synthetic tool used to test composition laws.', category: 'text', tags: [], input, output, run,
  examples: [{ input: input === 'none' ? undefined : 'x', check: () => true }], ...extra });
const tools = [
  mk('upper', 'text', 'text', (s) => s.toUpperCase()),
  mk('exclaim', 'text', 'text', (s) => s + '!'),
  mk('len', 'text', 'text', (s) => String(s.length)),
  mk('gen', 'none', 'text', () => 'seed'),
  mk('split', 'text', 'text[]', (s) => s.split(',')),
  mk('joint', 'text[]', 'text', (a) => a.join('+')),
  mk('boom', 'text', 'text', () => fail('INPUT', 'nope')),
  mk('crash', 'text', 'text', () => { throw new TypeError('secret internals'); }),
  mk('slow', 'text', 'text', async (s, _p, ctx) => { await new Promise((r) => setTimeout(r, 20)); ctx.check(); return s; }),
];
const byId = new Map(tools.map((t) => [t.id, t]));
const lookup = (id) => byId.get(id);
const T = (id, params) => ({ tool: 'syn.' + id, ...(params ? { params } : {}) });

test('contracts validate; malformed contracts are rejected with every problem', () => {
  for (const t of tools) assert.equal(validateContract(t), true);
  assert.throws(() => validateContract({ ...tools[0], id: 'Bad', version: 0, permissions: ['network'], deterministic: 'yes' }), (e) => e.code === 'CONTRACT' && e.detail.length >= 4);
  assert.throws(() => validateContract({ ...tools[0], input: 'image', permissions: [] }), /read-selected-files/);
  assert.throws(() => validateContract({ ...tools[0], permissions: ['clock'], deterministic: true }), /cannot be deterministic/);
  assert.throws(() => validateContract({ ...tools[0], limits: { timeoutMs: 1e12 } }), /tighten/);
  assert.throws(() => validateContract({ ...tools[0], examples: [] }), /example/);
});

test('sequential composition is associative in type and value', async () => {
  const rnd = prng(42);
  const unary = ['upper', 'exclaim', 'len'];
  for (let k = 0; k < 40; k++) {
    const pick = () => T(unary[Math.floor(rnd() * unary.length)]);
    const [a, b, c] = [pick(), pick(), pick()];
    const left = { seq: [{ seq: [a, b] }, c] }, right = { seq: [a, { seq: [b, c] }] }, flat = { seq: [a, b, c] };
    const tl = typecheck(left, 'text', lookup), tr = typecheck(right, 'text', lookup);
    assert.deepEqual(tl, tr);
    const input = 'w' + Math.floor(rnd() * 1000);
    const [vl, vr, vf] = await Promise.all([run(left, input, { lookup }), run(right, input, { lookup }), run(flat, input, { lookup })]);
    assert.equal(vl.value, vr.value); assert.equal(vl.value, vf.value);
  }
});

test('typecheck rejects ill-typed pipelines with a path, and never throws on garbage', () => {
  assert.equal(typecheck({ seq: [T('split'), T('upper')] }, 'text', lookup).error.code, 'TYPE');
  assert.equal(typecheck({ seq: [T('upper'), T('gen')] }, 'text', lookup).error.code, 'TYPE');
  assert.equal(typecheck({ tool: 'nope' }, 'text', lookup).error.code, 'UNKNOWN_TOOL');
  assert.equal(typecheck({ each: T('upper') }, 'text', lookup).error.code, 'TYPE');
  assert.equal(typecheck({ repeat: T('split'), max: 2 }, 'text', lookup).error.code, 'TYPE');
  assert.equal(typecheck({ repeat: T('upper'), max: LIMITS.maxRepeat + 1 }, 'text', lookup).error.code, 'PIPELINE');
  assert.equal(typecheck({ each: T('upper'), concurrency: 99 }, 'text[]', lookup).error.code, 'PIPELINE');
  assert.equal(typecheck({ branch: { if: { kind: 'eval', value: 'x' }, then: T('upper'), else: T('upper') } }, 'text', lookup).error.code, 'PIPELINE');
  const deep = Array.from({ length: 20 }).reduce((n) => ({ seq: [n] }), T('upper'));
  assert.equal(typecheck(deep, 'text', lookup).error.code, 'PIPELINE');
  const wide = { seq: Array.from({ length: LIMITS.maxNodes + 5 }, () => T('upper')) };
  assert.equal(typecheck(wide, 'text', lookup).error.code, 'PIPELINE');
  for (const junk of [null, 1, 'x', [], { seq: 'x' }, { seq: [] }, { __proto__: { tool: 'syn.upper' } }, { tool: 'syn.upper', params: [] }]) {
    const r = typecheck(junk, 'text', lookup);
    assert.equal(r.ok, false, JSON.stringify(junk));
    assert.ok(typeof r.error.path === 'string');
  }
});

test('typecheck is sound: runtime output conforms to the inferred type', async () => {
  const cases = [
    [{ seq: [T('split'), { each: T('upper'), concurrency: 3 }, T('joint')] }, 'a,b,c', 'A+B+C'],
    [{ all: [T('upper'), T('exclaim')] }, 'hi', ['HI', 'hi!']],
    [{ branch: { if: { kind: 'textIncludes', value: '@' }, then: T('upper'), else: T('exclaim') } }, 'a@b', 'A@B'],
    [{ repeat: T('exclaim'), max: 5, until: { kind: 'textIncludes', value: '!!!' } }, 'go', 'go!!!'],
    [{ seq: [T('gen'), T('upper')] }, undefined, 'SEED'],
    [{ seq: [T('upper'), { verify: { kind: 'textIncludes', value: 'A' } }] }, 'a', 'A'],
  ];
  for (const [p, input, expected] of cases) {
    const r = await run(p, input, { lookup, inType: input === undefined ? 'none' : 'text' });
    assert.ok(r.ok, JSON.stringify(r.error));
    assert.deepEqual(r.value, expected);
    assert.ok(r.trace.every((s) => typeof s.ms === 'number' && !('value' in s)), 'trace holds no content');
  }
});

test('failures are structured and stop the pipeline', async () => {
  const r = await run({ seq: [T('upper'), T('boom'), T('exclaim')] }, 'x', { lookup });
  assert.equal(r.ok, false); assert.equal(r.error.code, 'INPUT'); assert.equal(r.error.path, '$.seq[1]');
  assert.equal(r.trace.length, 1);
  const c = await run({ seq: [T('crash')] }, 'x', { lookup });
  assert.equal(c.error.code, 'INTERNAL');
  assert.ok(!c.error.message.includes('secret internals'), 'internal errors are not leaked verbatim: ' + c.error.message);
  const v = await run({ verify: { kind: 'textIncludes', value: 'zzz' } }, 'x', { lookup });
  assert.equal(v.error.code, 'VERIFY');
});

test('budgets bound steps and time; cancellation stops work', async () => {
  const many = { seq: Array.from({ length: 10 }, () => T('exclaim')) };
  assert.equal((await run(many, 'x', { lookup, budget: { steps: 3 } })).error.code, 'BUDGET');
  let clock = 0;
  assert.equal((await run(many, 'x', { lookup, budget: { ms: 5 }, now: () => (clock += 10) })).error.code, 'TIMEOUT');
  const ac = new AbortController();
  const pending = run({ seq: [T('slow'), T('slow'), T('slow')] }, 'x', { lookup, signal: ac.signal });
  setTimeout(() => ac.abort(), 5);
  assert.equal((await pending).error.code, 'CANCELLED');
});

test('mapBounded preserves order and never exceeds the concurrency bound', async () => {
  let live = 0, peak = 0;
  const out = await mapBounded([...Array(25).keys()], 4, async (x) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 1 + (x % 3))); live--; return x * 2; });
  assert.deepEqual(out, [...Array(25).keys()].map((x) => x * 2));
  assert.ok(peak <= 4);
});

test('predicates are total and boolean on arbitrary values', () => {
  const ps = [{ kind: 'mime', value: 'image/png' }, { kind: 'type', value: 'text' }, { kind: 'bytesAbove', value: 2 }, { kind: 'bytesAtMost', value: 2 }, { kind: 'count', op: 'gte', value: 2 }, { kind: 'not', p: { kind: 'type', value: 'text' } }, { kind: 'and', ps: [{ kind: 'type', value: 'text' }] }, { kind: 'or', ps: [{ kind: 'type', value: 'pdf' }] }];
  for (const p of ps) for (const v of ['abc', ['a', 'b'], { name: 'x', mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]) }]) assert.equal(typeof holds(p, v), 'boolean');
});

test('inferType classifies values by content', () => {
  assert.equal(inferType('x'), 'text');
  assert.equal(inferType(undefined), 'none');
  assert.equal(inferType([{ name: 'a.pdf', mime: '', bytes: new TextEncoder().encode('%PDF-1.7\n') }]), 'pdf[]');
  assert.throws(() => inferType([['x']]));
});

test('every published workflow typechecks against the real registry', async () => {
  const base = new URL('../../../src/freebies/tools/engine/ops/', import.meta.url).href;
  const registry = await loadRegistry({ importer: (n) => import(base + n + '.mjs') });
  const workflows = JSON.parse(readFileSync(new URL('../../../src/freebies/tools/workflows.json', import.meta.url), 'utf8'));
  assert.ok(workflows.length >= 10);
  const ids = new Set();
  for (const w of workflows) {
    assert.ok(!ids.has(w.id), 'unique id ' + w.id); ids.add(w.id);
    const r = typecheck(w.pipeline, w.input, registry.lookup);
    assert.ok(r.ok, `${w.id}: ${JSON.stringify(r.error)}`);
  }
});

test('pure text workflows produce their documented outcome', async () => {
  const base = new URL('../../../src/freebies/tools/engine/ops/', import.meta.url).href;
  const registry = await loadRegistry({ importer: (n) => import(base + n + '.mjs'), only: ['text', 'data', 'subtitle'] });
  const wf = Object.fromEntries(JSON.parse(readFileSync(new URL('../../../src/freebies/tools/workflows.json', import.meta.url), 'utf8')).map((w) => [w.id, w]));
  const clean = await run(wf['clean-pasted-list'].pipeline, '  pear\nApple\n\napple\nbanana  \n', { lookup: registry.lookup, inType: 'text' });
  assert.ok(clean.ok, JSON.stringify(clean.error));
  assert.equal(clean.value, 'Apple\nbanana\npear');
  const srt = '1\n00:00:01,000 --> 00:00:02,000\nHello\n\n2\n00:00:01,500 --> 00:00:03,000\nWorld\n';
  const vtt = await run(wf['subtitles-delay-to-vtt'].pipeline, srt, { lookup: registry.lookup, inType: 'text' });
  assert.ok(vtt.ok, JSON.stringify(vtt.error));
  assert.match(vtt.value, /^WEBVTT/);
  assert.match(vtt.value, /00:00:02\.000 --> /);
  const csv = await run(wf['spreadsheet-safe-csv'].pipeline, 'name,formula\n a ,=1+1\n\n a ,=1+1\n', { lookup: registry.lookup, inType: 'text' });
  assert.ok(csv.ok, JSON.stringify(csv.error));
  assert.ok(!/(^|,)=/m.test(csv.value), 'formulas neutralised: ' + csv.value);
  assert.equal(csv.value.trim().split(/\r?\n/).length, 2, 'duplicates and empty rows removed: ' + csv.value);
});
