'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SM = require('../../../src/freebies/lab/tools/stack-matcher.js');

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../fixtures/m5/lab-fixtures.json'), 'utf8')
);

test('stack-matcher: accepts both { resources: [...] } and [...] array shapes and excludes ineligible records', () => {
  const fromObject = SM.filterResources(fixtures.stackMatcher, {});
  const fromArray = SM.filterResources(fixtures.stackMatcher.resources, {});

  assert.equal(fromObject.matchCount, fromArray.matchCount);
  // Fixtures have 6 records: 1 paid_only, 1 suppressed, 1 free_trial (excluded by default), 3 default-visible.
  assert.equal(fromObject.eligibleCount, 4);
  assert.equal(fromObject.hiddenTrialCount, 1);
  assert.equal(fromObject.matchCount, 3);

  const slugs = fromObject.matches.map((m) => m.resource.slug);
  assert.equal(slugs.includes('excluded-paid-only'), false);
  assert.equal(slugs.includes('excluded-suppressed'), false);
  assert.equal(slugs.includes('opt-in-trial-entry'), false);
});

test('stack-matcher: reveals free_trial only when includeTrials is true', () => {
  const withTrials = SM.filterResources(fixtures.stackMatcher, { includeTrials: true });
  assert.equal(withTrials.matchCount, 4);
  const trialEntry = withTrials.matches.find((m) => m.resource.slug === 'opt-in-trial-entry');
  assert.ok(trialEntry);
  assert.ok(trialEntry.matchReasons.some((r) => /Include free trials/i.test(r)));
});

test('stack-matcher: handles all_levels skill, hardware filters, commercial filters, and null->Unknown honesty', () => {
  const noGpuBeginner = SM.filterResources(fixtures.stackMatcher, {
    hardware: 'no_gpu',
    skill: 'beginner',
    commercial: 'allowed'
  });
  assert.equal(noGpuBeginner.matchCount, 1);
  assert.equal(noGpuBeginner.matches[0].resource.slug, 'open-python-notes');
  assert.equal(noGpuBeginner.matches[0].display.githubStarsLabel, 'GitHub stars: 1200');

  const nullableResult = SM.filterResources(fixtures.stackMatcher, { journey: 'connect' });
  assert.equal(nullableResult.matchCount, 1);
  const d = nullableResult.matches[0].display;
  assert.equal(d.gpuRequired, 'Unknown');
  assert.equal(d.phoneFriendly, 'Unknown');
  assert.equal(d.skillLevel, 'Unknown');
  assert.equal(d.licenseSpdx, 'Unknown');
  assert.equal(d.commercialUse, 'Unknown');
  assert.equal(d.registrationRequired, 'Registration required');
  assert.equal(d.accountRequired, 'Account required');
});

test('stack-matcher: parses and serializes URL query params with strict allowlists and 200-char q cap', () => {
  const longQ = 'x'.repeat(250);
  const parsed = SM.parseQueryParams(
    `?q=${longQ}&journey=invalid_journey&access=osi_open_source&hardware=phone_friendly&skill=beginner&commercial=allowed&trials=1`
  );
  assert.equal(parsed.q.length, 200);
  assert.equal(parsed.journey, 'all');
  assert.equal(parsed.access, 'osi_open_source');
  assert.equal(parsed.hardware, 'phone_friendly');
  assert.equal(parsed.skill, 'beginner');
  assert.equal(parsed.commercial, 'allowed');
  assert.equal(parsed.includeTrials, true);

  const qs = SM.serializeQueryParams(parsed);
  const reparsed = SM.parseQueryParams(qs);
  assert.deepEqual(reparsed, parsed);
});

test('stack-matcher: handles empty catalog cleanly and provides clean sample catalog', () => {
  const empty = SM.filterResources({ resources: [] }, { q: 'video' });
  assert.equal(empty.matchCount, 0);
  assert.equal(empty.eligibleCount, 0);

  const sample = SM.getSampleCatalog();
  assert.ok(Array.isArray(sample.resources) && sample.resources.length >= 5);
  const sampleMatches = SM.filterResources(sample, {});
  assert.ok(sampleMatches.matchCount >= 4);
});

test('stack-matcher: supports live /freebies/data/catalog.json flat buildCatalogIndexEntry payloads and fails closed on unknown access classes', () => {
  const { buildCatalogIndexEntry } = require('../../../src/freebies/data.cjs');
  const sample = SM.getSampleCatalog();

  const flatCatalog = {
    catalog_version: 1,
    count: sample.resources.length,
    resources: sample.resources.map((r) => buildCatalogIndexEntry(r, r.access.class !== 'free_trial'))
  };

  // Default filter hides free_trial
  const defaultRes = SM.filterResources(flatCatalog, {});
  assert.equal(defaultRes.eligibleCount, 6);
  assert.equal(defaultRes.hiddenTrialCount, 1);
  assert.equal(defaultRes.matchCount, 5);
  assert.equal(defaultRes.matches.some((m) => m.display.accessClass === 'free_trial'), false);

  // Verify rank_score descending order (92 -> 90 -> 88 -> 87 -> 85)
  const scores = defaultRes.matches.map((m) => m.display.rankScore);
  assert.deepEqual(scores, [92, 90, 88, 87, 85]);

  // Verify GitHub stars label, verification_level, upsell, and null -> Unknown
  const llamaEntry = defaultRes.matches.find((m) => m.display.slug === 'llama-cpp-local-inference');
  assert.ok(llamaEntry);
  assert.equal(llamaEntry.display.githubStarsLabel, 'GitHub stars: 68000');
  assert.equal(llamaEntry.display.verificationLevel, 'source_verified');
  assert.equal(llamaEntry.display.contributorName, 'Georgi Gerganov & Contributors');

  const hfEntry = defaultRes.matches.find((m) => m.display.slug === 'huggingface-learn-hub');
  assert.ok(hfEntry);
  assert.equal(hfEntry.display.gpuRequired, 'Unknown');
  assert.equal(hfEntry.display.phoneFriendly, 'Unknown');
  assert.equal(hfEntry.display.skillLevel, 'Unknown');
  assert.equal(hfEntry.display.upsell, 'Optional Pro Spaces compute');

  // Opting into trials reveals free_trial
  const withTrials = SM.filterResources(flatCatalog, { includeTrials: true });
  assert.equal(withTrials.matchCount, 6);
  assert.equal(withTrials.matches.some((m) => m.display.accessClass === 'free_trial'), true);

  // Unrecognized or excluded access_class fails closed
  const bogusEntries = [
    {
      stable_id: 'bad:1',
      slug: 'bogus-class',
      title: 'Bogus Access',
      summary: 'Must fail closed',
      canonical_url: 'https://github.com/org/repo',
      access_class: 'unrecognized_access_tier'
    },
    {
      stable_id: 'bad:2',
      slug: 'paid-only',
      title: 'Paid Only',
      summary: 'Must fail closed',
      canonical_url: 'https://github.com/org/repo2',
      access_class: 'paid_only'
    },
    {
      stable_id: 'bad:3',
      slug: 'missing-access',
      title: 'Missing Access',
      summary: 'Must fail closed',
      canonical_url: 'https://github.com/org/repo3'
    }
  ];
  const rejectedRes = SM.filterResources(bogusEntries, { includeTrials: true });
  assert.equal(rejectedRes.eligibleCount, 0);
  assert.equal(rejectedRes.matchCount, 0);
});
