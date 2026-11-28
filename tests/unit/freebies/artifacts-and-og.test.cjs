'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');

const { loadFreebiesData } = require('../../../src/freebies/data.cjs');
const {
  buildVersionPayload,
  buildCatalogPayload,
  buildRssXml,
  emitStaticArtifacts
} = require('../../../src/freebies/assets.cjs');
const {
  wrapLines,
  buildOgSvg,
  generateOgImages
} = require('../../../src/freebies/og/generate.cjs');
const { makeSyntheticResource } = require('../../fixtures/synthetic.cjs');

const VALID_SITE_DIR = path.join(__dirname, '..', '..', 'fixtures', 'm4', 'valid-site');

test('wrapLines wraps home OG subtitle cleanly across 2 lines without premature word break', () => {
  const subtitle = 'Verified free AI tools, courses, repositories, and workflows with honest access terms.';
  const lines = wrapLines(subtitle, 62, 2);
  assert.equal(lines.length, 2);
  assert.equal(lines.join(' '), subtitle);
  assert.equal(lines[1].endsWith('…'), false);

  const longLines = wrapLines('One two three four five six seven eight nine ten eleven twelve thirteen fourteen', 20, 2);
  assert.equal(longLines.length, 2);
  assert.ok(longLines[1].endsWith('…'));
  assert.ok(longLines[1].length <= 20);
});

test('buildVersionPayload, buildCatalogPayload, and buildRssXml preserve eligibility parity', () => {
  const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
  const version = buildVersionPayload(data);
  const catalog = buildCatalogPayload(data);
  const rss = buildRssXml(data);

  assert.equal(version.catalog_version, 3);
  assert.equal(catalog.count, 5);
  assert.equal(catalog.resources.length, 5);

  // RSS includes active default-visible items and excludes free_trial and withdrawn/expired
  assert.ok(rss.includes('/freebies/r/filipino-va-starter-guide/'));
  assert.ok(rss.includes('/freebies/r/synthetic-video-toolkit/'));
  assert.equal(rss.includes('hosted-video-trial-studio'), false);
  assert.equal(rss.includes('retired-clip-tool'), false);
  assert.equal(rss.includes('expired-ai-webinar'), false);
});

test('buildOgSvg and sharp rasterization survive XML control chars and generate 1200x630 PNGs', async () => {
  const svg = buildOgSvg({
    kicker: 'TEST & <CHECK>',
    title: '\u001b[31mRed ANSI\u001b[0m & <Script>',
    subtitle: 'Safe\u0000 subtitle',
    badge: 'OK'
  });
  const meta = await sharp(Buffer.from(svg, 'utf8')).resize(1200, 630).png().toBuffer()
    .then((buf) => sharp(buf).metadata());
  assert.equal(meta.width, 1200);
  assert.equal(meta.height, 630);
});

test('generateOgImages blocks path traversal slugs and emitStaticArtifacts writes all outputs cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-og-test-'));
  try {
    const data = loadFreebiesData({ rootDir: VALID_SITE_DIR });
    const outFreebiesDir = path.join(tmpDir, 'build', 'freebies');
    const result = await emitStaticArtifacts(VALID_SITE_DIR, { data, outFreebiesDir });

    assert.equal(fs.existsSync(result.versionPath), true);
    assert.equal(fs.existsSync(result.catalogPath), true);
    assert.equal(fs.existsSync(result.feedPath), true);
    assert.ok(result.ogFiles.length >= 12);

    const homeMeta = await sharp(path.join(outFreebiesDir, 'og', 'home.png')).metadata();
    assert.equal(homeMeta.width, 1200);
    assert.equal(homeMeta.height, 630);

    // Traversal slug passed directly to generateOgImages is skipped safely and never writes outside ogDir
    const ogGuardDir = path.join(tmpDir, 'og-guard');
    const tamperedData = {
      ...data,
      activeResources: [makeSyntheticResource({ slug: '../../escape-dir' })]
    };
    const emitted = await generateOgImages(tamperedData, ogGuardDir);
    assert.equal(emitted.some((p) => p.includes('escape-dir')), false);
    assert.equal(fs.existsSync(path.join(tmpDir, 'escape-dir.png')), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
