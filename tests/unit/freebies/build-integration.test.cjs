'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { validateFreebies } = require('../../../scripts/validate-freebies.cjs');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const VALID_SITE_DIR = path.join(ROOT, 'tests', 'fixtures', 'm4', 'valid-site');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

test('assets/freebies/provenance.md matches all 24 asset files on disk without banned mockup strings', () => {
  const assetsDir = path.join(ROOT, 'assets', 'freebies');
  const provenancePath = path.join(assetsDir, 'provenance.md');
  const provenance = fs.readFileSync(provenancePath, 'utf8');

  for (const banned of ['★4.9', '★4.8', '5m ago', '12m ago', '26m ago', 'floating cities', 'urban drainage', 'EVER-GROWING']) {
    assert.equal(provenance.includes(banned), false, `provenance.md must not contain banned literal "${banned}"`);
  }

  const assetFiles = fs.readdirSync(assetsDir).filter((f) => f !== 'provenance.md');
  assert.equal(assetFiles.length, 24);
  for (const file of assetFiles) {
    assert.ok(provenance.includes(`assets/freebies/${file}`), `provenance.md missing entry for ${file}`);
  }
});

test('isolated full build + validateFreebies passes on synthetic valid-site fixture', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-m4-int-'));
  try {
    copyDir(path.join(ROOT, 'scripts'), path.join(tmpDir, 'scripts'));
    copyDir(path.join(ROOT, 'src'), path.join(tmpDir, 'src'));
    copyDir(path.join(ROOT, 'river'), path.join(tmpDir, 'river'));
    copyDir(path.join(ROOT, 'assets'), path.join(tmpDir, 'assets'));
    copyDir(path.join(ROOT, 'docs', 'freebies', 'schemas'), path.join(tmpDir, 'docs', 'freebies', 'schemas'));
    copyDir(VALID_SITE_DIR, tmpDir);

    execFileSync(process.execPath, [path.join(tmpDir, 'scripts', 'build-site.cjs')], {
      cwd: tmpDir,
      env: { ...process.env, NODE_PATH: path.join(ROOT, 'node_modules') },
      stdio: 'pipe'
    });

    const valResult = validateFreebies(tmpDir);
    assert.equal(valResult.ok, true, `validateFreebies failed: ${valResult.issues.join('; ')}`);
    assert.equal(valResult.activeResources, 5);

    const homeHtml = fs.readFileSync(path.join(tmpDir, 'build', 'freebies', 'index.html'), 'utf8');
    assert.equal((homeHtml.match(/<section\b/g) || []).length, 5);
    assert.ok(homeHtml.includes('/freebies/river.css'));
    assert.ok(homeHtml.includes('/freebies/home.css'));
    assert.ok(homeHtml.includes('/freebies/river.js'));

    const sitemap = fs.readFileSync(path.join(tmpDir, 'build', 'sitemap.xml'), 'utf8');
    assert.ok(sitemap.includes('/freebies/r/filipino-va-starter-guide/'));
    assert.equal(sitemap.includes('/freebies/r/retired-clip-tool/'), false);
    assert.equal(sitemap.includes('/freebies/saved/'), false);

    const headers = fs.readFileSync(path.join(tmpDir, 'build', '_headers'), 'utf8');
    assert.ok(headers.includes('/freebies/*'));
    assert.ok(headers.includes("script-src 'self'"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
