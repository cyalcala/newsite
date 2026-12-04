'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  isPublicEligible,
  explainEligibility
} = require('../../river/shared/eligibility.cjs');

const ROOT = path.resolve(__dirname, '../..');
const SNAPSHOT_PATH = path.join(ROOT, 'data', 'freebies', 'catalog.snapshot.json');
const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
const evalNow = snapshot.generated_at;
const DAY_MS = 86_400_000;

const activeResources = snapshot.resources.filter((res) => res.status === 'active');

function clone(value) {
  return structuredClone(value);
}

function assertIneligible(resource, label) {
  const result = explainEligibility(resource, evalNow);
  assert.equal(result.eligible, false, `expected ineligible after ${label} (${resource.slug})`);
}

test('contract: every active snapshot resource is eligible at snapshot generation time', () => {
  assert.ok(activeResources.length > 0, 'snapshot must contain active resources');
  for (const resource of activeResources) {
    assert.equal(
      isPublicEligible(resource, evalNow),
      true,
      `active resource not eligible: ${resource.slug} ${JSON.stringify(explainEligibility(resource, evalNow).reasons)}`
    );
  }
});

test('contract: removing required evidence or identity fields makes every active resource ineligible', () => {
  for (const original of activeResources) {
    const mutations = [
      [
        'delete access.evidence_url',
        (r) => {
          delete r.access.evidence_url;
        }
      ],
      [
        'delete license.evidence_url',
        (r) => {
          delete r.license.evidence_url;
        }
      ],
      [
        'empty verification.evidence_urls',
        (r) => {
          r.verification.evidence_urls = [];
        }
      ],
      [
        'delete canonical_url',
        (r) => {
          delete r.canonical_url;
        }
      ],
      [
        'delete contributor.url',
        (r) => {
          delete r.contributor.url;
        }
      ],
      [
        'delete access.class',
        (r) => {
          delete r.access.class;
        }
      ],
      [
        'delete verification.last_verified_at',
        (r) => {
          delete r.verification.last_verified_at;
        }
      ],
      [
        'future last_verified_at (+2 days)',
        (r) => {
          r.verification.last_verified_at = new Date(Date.parse(evalNow) + 2 * DAY_MS).toISOString();
        }
      ]
    ];

    for (const [label, mutate] of mutations) {
      const resource = clone(original);
      mutate(resource);
      assertIneligible(resource, label);
    }
  }
});

test('contract: excluded access classes, suppression, and withdrawn status make every active resource ineligible', () => {
  for (const original of activeResources) {
    for (const accessClass of ['paid_only', 'expired', 'unknown']) {
      const resource = clone(original);
      resource.access.class = accessClass;
      assertIneligible(resource, `access.class=${accessClass}`);
    }

    const suppressed = clone(original);
    suppressed.suppressed = true;
    assertIneligible(suppressed, 'suppressed=true');

    const withdrawn = clone(original);
    withdrawn.status = 'withdrawn';
    assertIneligible(withdrawn, 'status=withdrawn');
  }
});

test('contract: time-antitonicity (eligible now implies eligible at max(last_verified_at, now-30d))', () => {
  const nowMs = Date.parse(evalNow);
  for (const resource of activeResources) {
    if (!isPublicEligible(resource, evalNow)) continue;
    const verifiedMs = Date.parse(resource.verification.last_verified_at);
    const earlierNow = new Date(
      Math.max(Number.isNaN(verifiedMs) ? 0 : verifiedMs, nowMs - 30 * DAY_MS)
    ).toISOString();
    assert.equal(
      isPublicEligible(resource, earlierNow),
      true,
      `time-antitonicity violated for ${resource.slug} at ${earlierNow}`
    );
  }
});
