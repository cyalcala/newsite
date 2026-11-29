'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { loadFreebiesData } = require('../../../src/freebies/data.cjs');
const { buildFreebiesPages } = require('../../../src/freebies/pages.cjs');
const River = require('../../../src/freebies/river.js');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const data = loadFreebiesData({ rootDir: ROOT });
const synMap = River.normalizeSynonyms(data.synonyms);

test('M3 catalog query parser & serializer handle no_account, no_code, commercial, local safely', () => {
  const parsed = River.parseCatalogQuery('?no_account=1&no_code=true&commercial=1&local=1&device=phone');
  assert.equal(parsed.no_account, true);
  assert.equal(parsed.no_code, true);
  assert.equal(parsed.commercial, true);
  assert.equal(parsed.local, true);
  assert.equal(parsed.device, 'phone');

  const qs = River.serializeCatalogQuery(parsed);
  assert.match(qs, /no_account=1/);
  assert.match(qs, /no_code=1/);
  assert.match(qs, /commercial=1/);
  assert.match(qs, /local=1/);
});

test('M3 catalog filters enforce positive facts and never admit unknown/null values', () => {
  const base = data.catalogIndex.filter((e) => e.default_visible);

  const noAccount = River.filterCatalogItems(base, { no_account: true }, synMap);
  assert.ok(noAccount.length > 0);
  for (const item of noAccount) {
    assert.strictEqual(item.registration_required, false, item.slug);
    assert.strictEqual(item.account_required, false, item.slug);
  }

  const commercial = River.filterCatalogItems(base, { commercial: true }, synMap);
  assert.ok(commercial.length > 0);
  for (const item of commercial) {
    assert.equal(item.commercial_use, 'allowed', item.slug);
  }

  const phone = River.filterCatalogItems(base, { device: 'phone' }, synMap);
  assert.ok(phone.length > 0);
  for (const item of phone) {
    assert.strictEqual(item.phone_friendly, true, item.slug);
    assert.ok(item.os.some((o) => ['android', 'ios', 'web', 'browser', 'cross_platform'].includes(o)), item.slug);
  }

  const noCode = River.filterCatalogItems(base, { no_code: true }, synMap);
  assert.ok(noCode.length > 0);

  const local = River.filterCatalogItems(base, { local: true }, synMap);
  assert.ok(local.length > 0);
});

test('M3 Filipino & Taglish synonyms expand search terms to relevant resources', () => {
  const expanded = River.expandQueryTerms('trabaho', synMap);
  assert.ok(expanded.expandedTerms.includes('filipino-va'));
  const hits = River.filterCatalogItems(data.catalogIndex.filter((e) => e.default_visible), { q: 'trabaho' }, synMap);
  assert.ok(hits.length > 0);

  const phoneHits = River.filterCatalogItems(data.catalogIndex.filter((e) => e.default_visible), { q: 'cellphone' }, synMap);
  assert.ok(phoneHits.length > 0);
});

test('M3 Filipino guide page, subfooter Data-saver toggle, and detail Copy URL button render cleanly', () => {
  const pages = buildFreebiesPages({ data });
  const fil = pages.find((p) => p.path === '/freebies/filipino/');
  assert.ok(fil, 'missing /freebies/filipino/');
  assert.match(fil.body, /AI Freebies River sa Filipino/);
  assert.match(fil.body, /Data-saver mode/);
  assert.ok(!fil.robots || !/noindex/.test(fil.robots));
  assert.ok(fil.footerHtml.includes('data-river-lite-toggle'));
  assert.ok(fil.footerHtml.includes('/freebies/filipino/'));

  const detail = pages.find((p) => p.path.startsWith('/freebies/r/'));
  assert.ok(detail.body.includes('data-copy-text'));

  const catalogPage = pages.find((p) => p.path === '/freebies/catalog/');
  assert.ok(catalogPage.body.includes('river-filter-no-account'));
  assert.ok(catalogPage.body.includes('river-filter-no-code'));
  assert.ok(catalogPage.body.includes('river-filter-commercial'));
  assert.ok(catalogPage.body.includes('river-filter-local'));
});
