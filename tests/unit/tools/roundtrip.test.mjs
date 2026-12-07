// Property-based round-trip tests for inverse tool pairs. A seeded PRNG keeps runs reproducible
// while covering ASCII, Latin-1, astral-plane, control and whitespace characters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry } from '../../../src/freebies/tools/engine/ops/index.mjs';
import { execute } from '../../../src/freebies/tools/engine/core.mjs';

const base = new URL('../../../src/freebies/tools/engine/ops/', import.meta.url).href;
const registry = await loadRegistry({ importer: (n) => import(base + n + '.mjs') });
const tool = (id) => { const t = registry.lookup(id); assert.ok(t, `missing tool ${id}`); return t; };
const run = (id, input, params = {}) => execute(tool(id), input, params);

function prng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const POOLS = ['abcdefghijklmnopqrstuvwxyz', 'ABCXYZ0123456789', ' \t', '&<>"\'%+=/?#\\', 'éøßñüÆ', '漢字かな', '😀🌊🐈', '\u00a0\u2028'];
function randomText(rand, max = 40) {
  const n = Math.floor(rand() * max) + 1; let out = '';
  for (let i = 0; i < n; i++) { const pool = [...POOLS[Math.floor(rand() * POOLS.length)]]; out += pool[Math.floor(rand() * pool.length)]; }
  return out;
}
const CASES = 60;

const PAIRS = [
  ['encode.base64-encode', 'encode.base64-decode'],
  ['encode.url-encode', 'encode.url-decode'],
  ['encode.html-entities-encode', 'encode.html-entities-decode'],
  ['encode.hex-encode', 'encode.hex-decode'],
  ['encode.binary-encode', 'encode.binary-decode'],
  ['encode.unicode-escape', 'encode.unicode-unescape'],
  ['encode.string-escape', 'encode.string-unescape'],
  ['encode.qp-encode', 'encode.qp-decode'],
];

for (const [enc, dec] of PAIRS) {
  test(`${dec} ∘ ${enc} = id on random Unicode text`, async () => {
    const rand = prng(enc.length * 7919);
    for (let i = 0; i < CASES; i++) {
      const x = randomText(rand);
      const y = await run(enc, x);
      assert.equal(typeof y, 'string');
      assert.equal(await run(dec, y), x, `${enc} round trip failed for ${JSON.stringify(x)}`);
    }
  });
}

test('punycode round trip on Unicode labels', async () => {
  const rand = prng(42);
  for (let i = 0; i < CASES; i++) {
    const label = randomText(rand, 12).replace(/[^\p{L}\p{N}]/gu, '').toLowerCase() || 'a';
    const domain = `${label}.example`;
    const back = await run('encode.punycode-decode', await run('encode.punycode-encode', domain));
    assert.equal(back, domain);
  }
});

test('JSON flatten/unflatten and minify/format are inverse on random trees', async () => {
  const rand = prng(7);
  const key = () => randomText(rand, 6).replace(/[.[\]\s]/g, '') || 'k';
  const tree = (d) => {
    const o = {};
    const n = 1 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const r = rand();
      o[key()] = d > 2 || r < 0.4 ? (r < 0.2 ? Math.floor(rand() * 1000) : randomText(rand, 8)) : tree(d + 1);
    }
    return o;
  };
  for (let i = 0; i < CASES; i++) {
    const v = tree(0);
    const s = JSON.stringify(v);
    assert.deepEqual(JSON.parse(await run('data.json-minify', await run('data.json-format', s))), v);
    assert.deepEqual(JSON.parse(await run('data.json-unflatten', await run('data.json-flatten', s))), v, s);
  }
});

test('CSV → JSON → CSV preserves every cell including quotes, commas and newlines', async () => {
  const rand = prng(99);
  for (let i = 0; i < 30; i++) {
    const cols = ['name', 'note', 'n'];
    const rows = Array.from({ length: 1 + Math.floor(rand() * 5) }, () => ({ name: randomText(rand, 8), note: `${randomText(rand, 6)},"${randomText(rand, 4)}"\nline`, n: String(Math.floor(rand() * 100)) }));
    const json = JSON.stringify(rows);
    const csv = await run('data.json-to-csv', json);
    const back = JSON.parse(await run('data.csv-to-json', csv, { infer: false }));
    assert.deepEqual(back.map((r) => cols.map((c) => String(r[c]))), rows.map((r) => cols.map((c) => r[c])));
  }
});

const SRT = `1
00:00:01,000 --> 00:00:02,500
Hello there

2
00:00:03,000 --> 00:00:05,250
General Kenobi
two lines
`;

test('subtitle shift by +d then −d is the identity and SRT↔VTT round trips', async () => {
  const norm = (s) => s.replace(/\r\n/g, '\n').trim();
  for (const d of [250, 1000, 61_000]) {
    const there = await run('subtitle.shift', SRT, { offset: d });
    const back = await run('subtitle.shift', there, { offset: -d });
    assert.equal(norm(back), norm(SRT), `shift ${d}`);
  }
  const vtt = await run('subtitle.srt-to-vtt', SRT);
  assert.match(vtt, /^WEBVTT/);
  assert.equal(norm(await run('subtitle.vtt-to-srt', vtt)), norm(SRT));
});
