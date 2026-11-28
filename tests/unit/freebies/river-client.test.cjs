'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { loadFreebiesData } = require('../../../src/freebies/data.cjs');
const RiverClient = require('../../../src/freebies/river.js');

const VALID_SITE_DIR = path.join(__dirname, '..', '..', 'fixtures', 'm4', 'valid-site');

test('parseCatalogQuery & serializeCatalogQuery normalize device aliases and preserve state', () => {
  const q1 = RiverClient.parseCatalogQuery('?q=video&device=phone_friendly&sort=useful&page=2');
  assert.equal(q1.q, 'video');
  assert.equal(q1.device, 'phone');
  assert.equal(q1.sort, 'useful');
  assert.equal(q1.page, 2);
  assert.equal(q1.include_trials, false);

  const q2 = RiverClient.parseCatalogQuery('?device=no_gpu&include_trials=1&view=compact');
  assert.equal(q2.device, 'no-gpu');
  assert.equal(q2.include_trials, true);
  assert.equal(q2.view, 'compact');

  const serialized = RiverClient.serializeCatalogQuery(q1);
  assert.equal(serialized, '?q=video&device=phone&sort=useful&page=2');
  assert.equal(RiverClient.serializeCatalogQuery(RiverClient.parseCatalogQuery('')), '');
});

test('normalizeSynonyms & expandQueryTerms support outcome_intents safely without prototype pollution', () => {
  const rawSynonyms = JSON.parse(
    fs.readFileSync(path.join(VALID_SITE_DIR, 'content', 'freebies', 'synonyms.json'), 'utf8')
  );
  const synMap = RiverClient.normalizeSynonyms({
    ...rawSynonyms,
    __proto__: ['bad'],
    constructor: ['bad']
  });

  assert.equal(Object.hasOwn(synMap, '__proto__'), false);
  assert.equal(Object.hasOwn(synMap, 'constructor'), false);

  const expanded = RiverClient.expandQueryTerms('remove background noise', synMap);
  assert.ok(expanded.expandedTerms.includes('voice-cleanup'));
  assert.ok(expanded.expandedTerms.includes('denoise'));
});

test('filterCatalogItems excludes free_trial by default, matches outcome queries, and honors opt-in trials', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
  const synMap = RiverClient.normalizeSynonyms(data.synonyms);

  const defaultAll = RiverClient.filterCatalogItems(data.catalogIndex, RiverClient.parseCatalogQuery(''), synMap);
  assert.equal(defaultAll.length, 4);
  assert.equal(defaultAll.some((r) => r.access_class === 'free_trial'), false);

  const withTrials = RiverClient.filterCatalogItems(
    data.catalogIndex,
    RiverClient.parseCatalogQuery('?include_trials=1'),
    synMap
  );
  assert.equal(withTrials.length, 5);

  const explicitTrial = RiverClient.filterCatalogItems(
    data.catalogIndex,
    RiverClient.parseCatalogQuery('?access=free_trial'),
    synMap
  );
  assert.equal(explicitTrial.length, 1);
  assert.equal(explicitTrial[0].slug, 'hosted-video-trial-studio');

  const noiseMatches = RiverClient.filterCatalogItems(
    data.catalogIndex,
    RiverClient.parseCatalogQuery('?q=remove+background+noise'),
    synMap
  );
  assert.equal(noiseMatches.length, 1);
  assert.equal(noiseMatches[0].slug, 'browser-voice-denoiser');

  const phoneEarn = RiverClient.filterCatalogItems(
    data.catalogIndex,
    RiverClient.parseCatalogQuery('?journey=earn&device=phone'),
    synMap
  );
  assert.equal(phoneEarn.length, 1);
  assert.equal(phoneEarn[0].slug, 'filipino-va-starter-guide');
});

test('sortCatalogItems and paginateItems work deterministically', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
  const nonTrials = data.catalogIndex.filter((r) => r.access_class !== 'free_trial');

  const byUseful = RiverClient.sortCatalogItems(nonTrials, 'useful');
  assert.equal(byUseful[0].slug, 'filipino-va-starter-guide');

  const byTrending = RiverClient.sortCatalogItems(nonTrials, 'trending');
  assert.equal(byTrending[0].slug, 'synthetic-video-toolkit');

  const paged = RiverClient.paginateItems(nonTrials, 2, 2);
  assert.equal(paged.totalItems, 4);
  assert.equal(paged.totalPages, 2);
  assert.equal(paged.currentPage, 2);
  assert.equal(paged.items.length, 2);
});

test('polling backoff, update notice, bookmarks, returning diff, and safeClientHref behave safely', () => {
  const delay0 = RiverClient.computeNextPollDelayMs(0, () => 0.5);
  assert.ok(delay0 >= 60000 && delay0 <= 120000);
  const delay5 = RiverClient.computeNextPollDelayMs(5, () => 1);
  assert.ok(delay5 <= 600000);

  assert.equal(RiverClient.shouldShowUpdateNotice(3, { catalog_version: 4 }), true);
  assert.equal(RiverClient.shouldShowUpdateNotice(3, { catalog_version: 3 }), false);
  assert.equal(RiverClient.shouldShowUpdateNotice(3, null), false);

  assert.equal(RiverClient.normalizeBookmark({ id: 'a', slug: '../../bad', title: 'Bad' }), null);
  const bm = RiverClient.normalizeBookmark({ id: 'curated:ph-va-guide', slug: 'filipino-va-starter-guide', title: 'VA Guide' });
  assert.ok(bm);
  const txt = RiverClient.formatSavedText([bm], 'https://cyrusalcala.com');
  assert.ok(txt.includes('https://cyrusalcala.com/freebies/r/filipino-va-starter-guide/'));

  assert.deepEqual(RiverClient.computeReturningDiff(JSON.stringify({ catalog_version: 2 }), 3), {
    changed: true,
    fromVersion: 2,
    toVersion: 3
  });
  assert.deepEqual(RiverClient.computeReturningDiff(JSON.stringify({ catalog_version: 3 }), 3), {
    changed: false,
    fromVersion: 3,
    toVersion: 3
  });

  assert.equal(RiverClient.safeClientHref('javascript:alert(1)', '#'), '#');
  assert.equal(RiverClient.safeClientHref('https://169.254.169.254/meta', '#'), '#');
  assert.equal(RiverClient.safeClientHref('https://cyrusalcala.com/freebies/', '#'), 'https://cyrusalcala.com/freebies/');
});
