'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const baseline = require('../../../docs/freebies/river-next/protected-baseline.json');

const root = path.resolve(__dirname, '../../..');
const digest = (buffer) => createHash('sha256').update(buffer).digest('hex');
const flowLink = '<a class="river-mobile-link" href="/freebies/flow/">River Flow</a>';

const V19_UPGRADED_RIVER_ASSETS = new Set([
  'build/freebies/home.css',
  'build/freebies/og/home.png',
  'build/freebies/river.css',
  'build/freebies/river.js'
]);

test('all primary portfolio routes remain 100% byte-identical to main baseline', () => {
  let checked = 0;
  for (const [route, record] of Object.entries(baseline.routes)) {
    if (route.startsWith('/freebies')) continue;
    const html = fs.readFileSync(path.join(root, 'build', record.file), 'utf8');
    assert.equal(digest(html), record.sha256, `Primary portfolio route drifted: ${route}`);
    checked += 1;
  }
  assert.ok(checked >= 15, `expected >=15 primary portfolio routes checked, got ${checked}`);
});

test('all protected portfolio originals, fonts, Digital Paradise art, and untouched River assets match main byte-for-byte', () => {
  let checked = 0;
  for (const [file, record] of Object.entries(baseline.assets)) {
    if (V19_UPGRADED_RIVER_ASSETS.has(file)) continue;
    const bytes = fs.readFileSync(path.join(root, file));
    assert.equal(digest(bytes), record.sha256, `Protected asset drifted: ${file}`);
    checked += 1;
  }
  assert.ok(checked >= 100, `expected >=100 untouched assets verified, got ${checked}`);
});
