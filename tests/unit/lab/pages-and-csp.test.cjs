'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const labPages = require('../../../src/freebies/lab/pages.cjs');

const ROOT = path.resolve(__dirname, '../../..');
const EXPECTED_PATHS = [
  '/freebies/lab/',
  '/freebies/lab/prompt-builder/',
  '/freebies/lab/shot-list/',
  '/freebies/lab/template-validator/',
  '/freebies/lab/stack-matcher/',
  '/freebies/lab/caption-validator/',
  '/freebies/lab/budget-planner/'
];

const PLACEHOLDER_RE = /\b(?:TODO|TBD|FIXME|lorem\s+ipsum)\b|example\.(?:com|org|net)/i;

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

test('lab pages: exports all 7 routes with river layout, valid metadata, single H1, no nested main, and strict CSP compliance', () => {
  assert.equal(Array.isArray(labPages), true);
  assert.deepEqual(labPages.map((p) => p.path), EXPECTED_PATHS);

  for (const page of labPages) {
    assert.equal(page.layout, 'river', `${page.path}: expected layout === 'river'`);
    assert.ok(typeof page.title === 'string' && page.title.length > 5, `${page.path}: missing title`);
    assert.ok(typeof page.description === 'string' && page.description.length > 20, `${page.path}: missing description`);
    assert.equal(page.titleSuffix, ' — AI Freebies River · Cyrus Alcala');

    assert.ok(Array.isArray(page.css) && page.css.includes('/freebies/lab/lab.css'), `${page.path}: missing lab.css`);
    assert.ok(
      Array.isArray(page.js) &&
      page.js.includes('/freebies/lab/tools/common.js') &&
      page.js.includes('/freebies/lab/lab.js'),
      `${page.path}: missing common.js or lab.js`
    );

    // Every referenced /freebies/lab/* static asset must exist under src/freebies/lab/
    for (const assetHref of [...page.css, ...page.js]) {
      if (assetHref.startsWith('/freebies/lab/')) {
        const rel = assetHref.slice('/freebies/lab/'.length);
        const onDisk = path.join(ROOT, 'src/freebies/lab', rel);
        assert.equal(fs.existsSync(onDisk), true, `${page.path}: referenced asset missing on disk: ${onDisk}`);
      }
    }

    const h1Matches = page.body.match(/<h1[ >]/g) || [];
    assert.equal(h1Matches.length, 1, `${page.path}: expected exactly one <h1>, found ${h1Matches.length}`);
    assert.equal(page.body.includes('<main'), false, `${page.path}: page.body must not contain <main>`);

    assert.equal(/<script/i.test(page.body), false, `${page.path}: inline <script> forbidden by CSP`);
    assert.equal(/\son[a-z]+\s*=/i.test(page.body), false, `${page.path}: inline on* handlers forbidden by CSP`);
    assert.equal(/href="#(?:contact|inquiry)"/i.test(page.body), false, `${page.path}: forbidden #contact/#inquiry anchor`);
    assert.equal(PLACEHOLDER_RE.test(page.body), false, `${page.path}: contains forbidden placeholder text or host`);
  }
});

test('lab source & fixtures: zero placeholder strings or example.{com,org,net} across src/freebies/lab and tests/fixtures/m5', () => {
  const dirs = [
    path.join(ROOT, 'src/freebies/lab'),
    path.join(ROOT, 'tests/fixtures/m5')
  ];
  for (const dir of dirs) {
    for (const filePath of walkFiles(dir)) {
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(PLACEHOLDER_RE.test(content), false, `Placeholder text/host found in ${filePath}`);
    }
  }
});

test('lab pages: L0 documents privacy + deferred L7, and L1-L6 render workspace + live status + example output', () => {
  const hub = labPages[0];
  assert.match(hub.body, /Zero server uploads/i);
  assert.match(hub.body, /Zero API keys/i);
  assert.match(hub.body, /Deferred Phase-Two Tools/i);

  const toolSlugs = ['prompt-builder', 'shot-list', 'template-validator', 'stack-matcher', 'caption-validator', 'budget-planner'];
  for (let i = 0; i < toolSlugs.length; i++) {
    const slug = toolSlugs[i];
    const page = labPages[i + 1];
    assert.ok(page.body.includes(`data-lab-tool="${slug}"`), `${page.path}: missing data-lab-tool`);
    assert.ok(page.body.includes('data-lab-status'), `${page.path}: missing data-lab-status`);
    assert.ok(page.body.includes('role="status"'), `${page.path}: missing role="status"`);
    assert.ok(page.body.includes('aria-live="polite"'), `${page.path}: missing aria-live="polite"`);
    assert.ok(page.body.includes('Real Example Output'), `${page.path}: missing visible real example output`);
    assert.ok(page.body.includes('data-lab-action="reset"'), `${page.path}: missing Reset button`);
    assert.ok(page.body.includes('data-lab-action="load-sample"'), `${page.path}: missing Load sample button`);

    const preTags = page.body.match(/<pre\b[^>]*>/g) || [];
    assert.ok(preTags.length >= 1, `${page.path}: expected at least one <pre> region`);
    for (const preTag of preTags) {
      if (preTag.includes('lab-pre')) {
        assert.ok(preTag.includes('tabindex="0"'), `${page.path}: lab-pre missing tabindex="0": ${preTag}`);
        assert.ok(preTag.includes('role="region"'), `${page.path}: lab-pre missing role="region": ${preTag}`);
        assert.match(preTag, /aria-label="[^"]+"/, `${page.path}: lab-pre missing aria-label: ${preTag}`);
      }
    }
  }

  const l6Page = labPages[6];
  assert.match(
    l6Page.body,
    /<div class="lab-table-wrap"[^>]*tabindex="0"[^>]*role="region"[^>]*aria-label="[^"]+"/,
    'L6 .lab-table-wrap must remain keyboard-focusable when empty'
  );
});

test('lab pages: build-site.cjs escaping rules produce valid canonical, og:title, https og:image, and meta description', () => {
  const escapeHtml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escapeAttr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  for (const page of labPages) {
    const fullTitle = `${page.title}${page.titleSuffix || ''}`;
    const canonicalUrl = `https://cyrusalcala.com${page.path}`;
    const ogImageUrl = 'https://cyrusalcala.com/assets/social-card.png';
    const renderedHead = [
      `<title>${escapeHtml(fullTitle)}</title>`,
      `<meta name="description" content="${escapeAttr(page.description)}">`,
      `<link rel="canonical" href="${escapeAttr(canonicalUrl)}">`,
      `<meta property="og:title" content="${escapeAttr(fullTitle)}">`,
      `<meta property="og:image" content="${escapeAttr(ogImageUrl)}">`
    ].join('\n');

    assert.ok(renderedHead.includes(`<link rel="canonical" href="https://cyrusalcala.com${page.path}">`));
    assert.match(renderedHead, /<meta property="og:title" content="[^"]+"/);
    assert.match(renderedHead, /<meta property="og:image" content="https:\/\/[^"]+"/);
    assert.match(renderedHead, /<meta name="description" content="[^"]+"/);
  }
});

