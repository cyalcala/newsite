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

test('protected route output exactly matches main apart from the two additive home links', () => {
  for (const [route, record] of Object.entries(baseline.routes)) {
    let html = fs.readFileSync(path.join(root, 'build', record.file), 'utf8');
    if (route === '/freebies/' && html.includes(flowLink)) {
      assert.equal(html.split(flowLink).length - 1, 2, 'desktop and mobile must expose the same entry');
      html = html.replaceAll(flowLink, '');
    }
    assert.equal(digest(html), record.sha256, route);
  }
});

test('protected source originals, fonts, styles, scripts and emitted assets match main', () => {
  for (const [file, record] of Object.entries(baseline.assets)) {
    const bytes = fs.readFileSync(path.join(root, file));
    assert.equal(digest(bytes), record.sha256, file);
  }
});
