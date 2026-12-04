'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  SLUG_RE,
  mergeSynonyms,
  loadFreebiesData
} = require('../../../src/freebies/data.cjs');
const { makeSyntheticResource, makeSyntheticSnapshot } = require('../../fixtures/synthetic.cjs');

const VALID_SITE_DIR = path.join(__dirname, '..', '..', 'fixtures', 'm4', 'valid-site');
const EDGE_CASES = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', 'm4', 'edge-cases.json'), 'utf8')
);

test('loadFreebiesData loads valid-site fixture with trial exclusion and kit/track parity', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });

  assert.equal(data.activeResources.length, 5);
  assert.equal(data.defaultVisibleResources.length, 4);
  assert.equal(data.eligibleById.has('curated:hosted-trial-studio'), true);
  assert.equal(
    data.defaultVisibleResources.some((r) => r.stable_id === 'curated:hosted-trial-studio'),
    false
  );

  // Today's Flow and RSS exclude free_trial and withdrawn/expired
  assert.equal(
    data.todaysFlowItems.some((c) => c.stable_id === 'curated:hosted-trial-studio'),
    false
  );
  assert.equal(
    data.rssItems.some((c) => c.stable_id === 'curated:hosted-trial-studio'),
    false
  );
  assert.equal(data.unavailable.length, 2);
  assert.equal(data.kits.length, 1);
  assert.equal(data.tracks.length, 1);
  assert.equal(data.journeys.length, 5);
});

test('mergeSynonyms reads both synonyms map and outcome_intents without object coercion or prototype pollution', () => {
  const rawFromContent = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', '..', '..', 'content', 'freebies', 'synonyms.json'), 'utf8')
  );
  const merged = mergeSynonyms(rawFromContent);

  assert.ok(Array.isArray(merged['remove background noise']));
  assert.ok(merged['remove background noise'].includes('voice-cleanup'));
  assert.ok(merged['remove background noise'].includes('denoise'));
  assert.ok(Array.isArray(merged.video));
  assert.ok(merged.video.includes('ai-video'));

  for (const val of Object.values(merged)) {
    assert.ok(Array.isArray(val));
    for (const item of val) {
      assert.equal(typeof item, 'string');
      assert.equal(item.includes('[object'), false);
    }
  }

  // Prototype pollution resistance
  const malicious = JSON.parse(
    '{"__proto__":["pwned"],"constructor":["bad"],"prototype":["bad"],"synonyms":{"toString":["safe-alias"],"obj_junk":[{"nested":1}]},"outcome_intents":[{"phrase":"__proto__","aliases":["bad"],"target_tags":["bad"]},{"phrase":"clean audio","aliases":["denoise",123],"target_tags":["voice-cleanup"]}]}'
  );
  const safeMerged = mergeSynonyms(malicious);
  assert.equal(({}).pwned, undefined);
  assert.equal(Object.hasOwn(safeMerged, '__proto__'), false);
  assert.equal(Object.hasOwn(safeMerged, 'constructor'), false);
  assert.equal(Object.hasOwn(safeMerged, 'prototype'), false);
  assert.deepEqual(safeMerged.tostring, ['safe-alias']);
  assert.equal(safeMerged.obj_junk, undefined);
  assert.deepEqual(safeMerged['clean audio'], ['denoise', 'voice-cleanup']);
});

test('loadFreebiesData enforces SLUG_RE and rejects ineligible, traversal, and colliding entries', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-data-test-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'data', 'freebies'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'content', 'freebies', 'kits'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'content', 'freebies', 'tracks'), { recursive: true });

    const validRes = makeSyntheticResource();
    const traversalRes = makeSyntheticResource({
      stable_id: 'github:repo:900002',
      slug: '../../escape-dir'
    });
    const paidRes = makeSyntheticResource({
      stable_id: 'github:repo:900003',
      slug: 'paid-product',
      access: { class: 'paid_only' }
    });
    const ssrfRes = makeSyntheticResource({
      stable_id: 'github:repo:900004',
      slug: 'ssrf-product',
      canonical_url: 'https://169.254.169.254/latest/meta-data/'
    });

    const snap = makeSyntheticSnapshot({
      resources: [validRes, traversalRes, paidRes, ssrfRes],
      unavailable: [
        {
          stable_id: 'github:repo:900099',
          slug: '../bad-unavail',
          title: 'Bad Slug',
          reason: 'withdrawn',
          alternative_stable_id: null,
          at: '2026-11-28T00:00:00Z'
        },
        {
          stable_id: 'github:repo:900001',
          slug: 'synthetic-video-toolkit',
          title: 'Colliding With Active',
          reason: 'withdrawn',
          alternative_stable_id: null,
          at: '2026-11-28T00:00:00Z'
        }
      ]
    });

    fs.writeFileSync(path.join(tmpDir, 'data', 'freebies', 'catalog.snapshot.json'), JSON.stringify(snap));
    fs.writeFileSync(
      path.join(tmpDir, 'content', 'freebies', 'kits', 'bad.json'),
      JSON.stringify({ slug: '../../bad-kit', title: 'Bad Kit' })
    );
    fs.writeFileSync(
      path.join(tmpDir, 'content', 'freebies', 'tracks', 'bad.json'),
      JSON.stringify({ slug: 'Bad_Track!', title: 'Bad Track' })
    );

    const data = loadFreebiesData({ rootDir: tmpDir });
    assert.equal(data.activeResources.length, 1);
    assert.equal(data.activeResources[0].slug, 'synthetic-video-toolkit');
    assert.equal(data.unavailable.length, 0);
    assert.equal(data.kits.length, 0);
    assert.equal(data.tracks.length, 0);

    for (const badSlug of EDGE_CASES.traversal_slugs) {
      assert.equal(SLUG_RE.test(badSlug), false);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
