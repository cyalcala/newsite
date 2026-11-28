'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  escapeHtml,
  escapeAttr,
  escapeXml,
  safeInlineJson,
  safeHref,
  formatUnknown,
  formatBoolean,
  formatDateIso,
  formatDateHuman,
  slugify
} = require('../../../src/freebies/escape.cjs');

const edgeCases = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', 'm4', 'edge-cases.json'), 'utf8')
);

test('escapeHtml & escapeAttr strip illegal control chars and neutralize XSS payloads', () => {
  for (const payload of edgeCases.xss_payloads) {
    const outHtml = escapeHtml(payload);
    const outAttr = escapeAttr(payload);
    assert.equal(outHtml.includes('<'), false);
    assert.equal(outHtml.includes('>'), false);
    assert.equal(outAttr.includes('"'), false);
    assert.equal(outAttr.includes("'"), false);
  }

  for (const ctrl of edgeCases.control_char_strings) {
    const out = escapeHtml(ctrl);
    // eslint-disable-next-line no-control-regex
    assert.equal(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(out), false);
  }
  assert.equal(escapeHtml('Keep\ttab\nand\rcr'), 'Keep\ttab\nand\rcr');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

test('escapeXml strips XML 1.0 disallowed control chars and escapes entities', () => {
  const ansi = '\u001b[31mRed & <Bold> "Text" \'Here\'\u0000\u0007';
  const out = escapeXml(ansi);
  assert.equal(out, '[31mRed &amp; &lt;Bold&gt; &quot;Text&quot; &apos;Here&apos;');
  // eslint-disable-next-line no-control-regex
  assert.equal(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(out), false);
  assert.equal(escapeXml(null), '');
});

test('safeInlineJson escapes script-breaking characters and line separators', () => {
  const raw = { html: '</script><script>alert("x")</script>&\u2028\u2029' };
  const serialized = safeInlineJson(raw);
  assert.equal(serialized.includes('</script>'), false);
  assert.equal(serialized.includes('&'), false);
  assert.equal(serialized.includes('\u2028'), false);
  assert.equal(serialized.includes('\u2029'), false);
  assert.deepEqual(JSON.parse(serialized), raw);
});

test('safeHref allows safe relative and public HTTPS URLs and blocks unsafe/SSRF URLs', () => {
  assert.equal(safeHref('/freebies/catalog/?q=video'), '/freebies/catalog/?q=video');
  assert.equal(safeHref('https://github.com/synthetic-org/tool'), 'https://github.com/synthetic-org/tool');
  assert.equal(safeHref('https://remotejobs-ph.pages.dev/'), 'https://remotejobs-ph.pages.dev/');

  for (const bad of edgeCases.unsafe_urls) {
    assert.equal(safeHref(bad, '#blocked'), '#blocked', `expected unsafe URL rejected: ${bad}`);
  }
});

test('formatUnknown, formatBoolean, formatDateIso, formatDateHuman, and slugify behave deterministically', () => {
  assert.equal(formatUnknown(null), 'Unknown');
  assert.equal(formatUnknown(undefined), 'Unknown');
  assert.equal(formatUnknown('   '), 'Unknown');
  assert.equal(formatUnknown(0), '0');

  assert.equal(formatBoolean(true), 'Yes');
  assert.equal(formatBoolean(false), 'No');
  assert.equal(formatBoolean(null), 'Unknown');

  assert.equal(formatDateIso('2026-11-28T02:00:00Z'), '2026-11-28');
  assert.equal(formatDateIso('not-a-date'), null);
  assert.equal(formatDateHuman('2026-11-28T02:00:00Z'), 'Nov 28, 2026');
  assert.equal(formatDateHuman(null), 'Unknown');

  assert.equal(slugify('  AI Freebies & River! '), 'ai-freebies-river');
  assert.equal(slugify(null), '');
});
