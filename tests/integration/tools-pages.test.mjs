// River Tools page generation: completeness, CSP-compatibility and preservation guards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { buildToolPages, loadManifest } = require('../../src/freebies/tools/page.cjs');
const { buildCompassPages, loadCompassData } = require('../../src/freebies/tools/compass.cjs');

const manifest = loadManifest();
const pages = [...buildToolPages(), ...buildCompassPages()];

test('every tool in the manifest has exactly one page, and every page path is unique', () => {
  const paths = pages.map((p) => p.path);
  assert.equal(new Set(paths).size, paths.length);
  for (const t of manifest.tools) assert.ok(paths.includes(`/freebies/tools/${t.slug}/`), t.id);
  for (const p of ['/freebies/tools/', '/freebies/tools/workflows/', '/freebies/tools/canvas/', '/freebies/compass/', '/freebies/signal/']) assert.ok(paths.includes(p), p);
});

test('published counts are real: index states the actual number of tools and workflows', () => {
  const index = pages.find((p) => p.path === '/freebies/tools/');
  assert.match(index.body, new RegExp(`${manifest.tools.length} working tools and ${manifest.workflows.length} workflows`));
  const cards = index.body.match(/class="rt-card"/g) || [];
  assert.equal(cards.length, manifest.tools.length);
});

test('pages are CSP-compatible: no inline scripts, handlers, external scripts or styles', () => {
  for (const p of pages) {
    assert.ok(!/<script(?![^>]*\bsrc=)/i.test(p.body), `${p.path} inline script`);
    assert.ok(!/\son[a-z]+\s*=/i.test(p.body), `${p.path} inline handler`);
    assert.ok(!/\sstyle\s*=/i.test(p.body), `${p.path} inline style`);
    assert.ok(!/(src|href)="(https?:)?\/\/(?!cyrusalcala\.com)/i.test(p.body.replace(/<a [^>]*>/g, '')), `${p.path} external asset`);
    for (const asset of [...p.css, ...p.js]) assert.ok(asset.startsWith('/freebies/'), asset);
  }
});

test('River layout and the original illustration are reused, never replaced', () => {
  for (const p of pages) assert.equal(p.layout, 'river');
  const index = pages.find((p) => p.path === '/freebies/tools/');
  assert.match(index.body, /src="\/freebies\/assets\/reference-river\.avif"/);
});

test('Compass never invents data: unknown values are labelled Unknown', () => {
  const { compass } = loadCompassData();
  const shown = new Set(compass.defaultRanking.slice(0, 40).map((r) => r.slug));
  const page = pages.find((p) => p.path === '/freebies/compass/');
  const known = new Set(['allowed', 'restricted', 'noncommercial_only']);
  if (compass.items.some((i) => shown.has(i.slug) && !known.has(i.commercial_use))) assert.match(page.body, /Commercial use unknown/);
  if (compass.items.some((i) => shown.has(i.slug) && Object.values(i.factors).includes(null))) assert.match(page.body, /class="rt-unknown">Unknown</);
  assert.ok(!/★|Trending|Hot\b|\dm ago/.test(page.body));
  for (const r of compass.defaultRanking) assert.ok(r.score >= 0 && r.score <= 1);
});

test('browser modules never import the Jev judge or network helpers', () => {
  const dirs = ['src/freebies/tools/public', 'src/freebies/tools/engine', 'src/freebies/tools/engine/ops'];
  for (const d of dirs) for (const f of readdirSync(new URL('../../' + d, import.meta.url))) {
    if (!/\.(mjs|js)$/.test(f)) continue;
    const src = readFileSync(new URL(`../../${d}/${f}`, import.meta.url), 'utf8');
    assert.ok(!/judge\.cjs|openrouter/i.test(src), `${d}/${f}`);
    assert.ok(!/fetch\(\s*['"`]https?:/i.test(src), `${d}/${f} external fetch`);
    assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket\(/.test(src), `${d}/${f} network API`);
    assert.ok(!/\beval\(|new Function\(/.test(src), `${d}/${f} dynamic code`);
  }
});
