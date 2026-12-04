'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const {
  VALID_ACCESS_CLASSES,
  ELIGIBLE_ACCESS_CLASSES,
  EXCLUDED_ACCESS_CLASSES,
  VALID_VERIFICATION_LEVELS,
  isSafePublicHttpsUrl,
  explainEligibility,
  isPublicEligible,
  isDefaultCatalogVisible
} = require('../../river/shared/eligibility.cjs');

const {
  SCHEMA_FILES,
  loadSchemas,
  validateAgainstSchema,
  validateFreebies
} = require('../../scripts/validate-freebies.cjs');

const {
  makeSyntheticResource,
  makeSyntheticSnapshot,
  makeSyntheticSourceRegistry,
  makeSyntheticKit,
  makeSyntheticTrack
} = require('../fixtures/synthetic.cjs');

const ROOT = path.resolve(__dirname, '../..');
const SCHEMAS_DIR = path.join(ROOT, 'docs', 'freebies', 'schemas');

test('eligibility: constants cover all 16 access classes and 4 verification levels', () => {
  assert.equal(VALID_ACCESS_CLASSES.length, 16);
  assert.equal(ELIGIBLE_ACCESS_CLASSES.size, 13);
  assert.equal(EXCLUDED_ACCESS_CLASSES.size, 3);
  assert.deepEqual(VALID_VERIFICATION_LEVELS, [
    'discovered',
    'source_verified',
    'editorially_curated',
    'hands_on_tested'
  ]);
});

test('eligibility: accepts all 13 eligible access classes and separates free_trial default visibility', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  for (const accessClass of ELIGIBLE_ACCESS_CLASSES) {
    const res = makeSyntheticResource({
      access: { class: accessClass }
    });
    assert.equal(isPublicEligible(res, now), true, `expected ${accessClass} to be eligible`);
    if (accessClass === 'free_trial') {
      assert.equal(isDefaultCatalogVisible(res, now), false, 'free_trial must be hidden from default catalog');
    } else {
      assert.equal(isDefaultCatalogVisible(res, now), true, `expected ${accessClass} to be default visible`);
    }
  }
});

test('eligibility: rejects paid_only, expired, unknown, suppressed, non-active status, safety flags, bad verification, and expired events', () => {
  const now = new Date('2026-11-28T12:00:00Z');

  for (const badClass of ['paid_only', 'expired', 'unknown', 'invalid_class']) {
    const r = makeSyntheticResource({ access: { class: badClass } });
    assert.equal(isPublicEligible(r, now), false, `expected ${badClass} to fail`);
  }

  assert.equal(isPublicEligible(makeSyntheticResource({ suppressed: true }), now), false);
  for (const badStatus of ['withdrawn', 'expired', 'held', 'quarantined', 'rejected']) {
    assert.equal(isPublicEligible(makeSyntheticResource({ status: badStatus }), now), false);
  }
  assert.equal(isPublicEligible(makeSyntheticResource({ safety_flags: ['unverified_download'] }), now), false);

  for (const badLevel of ['quarantined', 'rejected', 'held', 'unknown']) {
    assert.equal(
      isPublicEligible(makeSyntheticResource({ verification: { level: badLevel } }), now),
      false
    );
  }
  assert.equal(
    isPublicEligible(makeSyntheticResource({ verification: { evidence_urls: [] } }), now),
    false
  );

  // Event expiry checks
  assert.equal(
    isPublicEligible(
      makeSyntheticResource({
        access: { class: 'time_limited_event' },
        event: { starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-11-28T12:00:00Z' }
      }),
      now
    ),
    false
  );
  assert.equal(
    isPublicEligible(
      makeSyntheticResource({
        access: { class: 'time_limited_event' },
        event: { starts_at: '2026-11-01T00:00:00Z', ends_at: 'not-a-date' }
      }),
      now
    ),
    false
  );
  assert.equal(
    isPublicEligible(
      makeSyntheticResource({
        access: { class: 'time_limited_event' },
        event: { starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-12-15T00:00:00Z' }
      }),
      now
    ),
    true
  );

  // Fail closed on invalid `now`
  assert.equal(isPublicEligible(makeSyntheticResource(), 'invalid-now'), false);
  assert.equal(explainEligibility(null, now).eligible, false);
});

test('SSRF URL guard: accepts safe public HTTPS URLs and blocks private/internal/obfuscated/credential/fragment URLs', () => {
  const validUrls = [
    'https://github.com/microsoft/AI-For-Beginners',
    'https://cs50.harvard.edu/ai/',
    'https://huggingface.co/learn?ref=catalog',
    'https://remotejobs-ph.pages.dev/'
  ];
  for (const u of validUrls) {
    assert.equal(isSafePublicHttpsUrl(u), true, `expected valid URL: ${u}`);
  }

  const unsafeUrls = [
    '',
    null,
    123,
    'http://github.com/org/repo',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'https://user:pass@github.com/org/repo',
    'https://github.com/org/repo#readme',
    'https://localhost/admin',
    'https://api.localhost/v1',
    'https://service.local/api',
    'https://metadata.internal/latest',
    'https://intranet/secret',
    'https://127.0.0.1/status',
    'https://10.0.0.5/api',
    'https://172.16.0.1/api',
    'https://192.168.1.10/api',
    'https://169.254.169.254/latest/meta-data/',
    'https://100.64.0.1/cgnat',
    'https://0.0.0.0/',
    'https://224.0.0.1/',
    'https://240.0.0.1/',
    'https://[::1]/',
    'https://[::]/',
    'https://[fe80::1]/',
    'https://[fc00::1]/',
    'https://[fd12:3456::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://[::ffff:169.254.169.254]/',
    'https://2130706433/',
    'https://0x7f000001/',
    'https://0177.0.0.1/',
    'https://127.1/',
    'https://localhost../',
    'https://foo.internal../',
    'https://foo.local../',
    'https://127.0.0.1../',
    'https://.localhost/',
    'https://[::ffff:0:127.0.0.1]/',
    'https://[::ffff:0:a9fe:a9fe]/',
    'https://[64:ff9b::127.0.0.1]/',
    'https://[64:ff9b::169.254.169.254]/',
    'https://[64:ff9b:1::10.0.0.1]/',
    'https://[64:ff9b:1::198.51.100.1]/',
    'https://[2001:0000:4136:e378::127.0.0.1]/',
    'https://[2001:0000:4136:e378::80ff:fffe]/',
    'https://[2001::1]/',
    'HTTPS://github.com/x/y',
    'HtTpS://github.com/x/y'
  ];
  for (const u of unsafeUrls) {
    assert.equal(isSafePublicHttpsUrl(u), false, `expected unsafe URL rejected: ${String(u)}`);
  }

  // Public IPv6 and public NAT64 controls remain allowed
  assert.equal(isSafePublicHttpsUrl('https://[2606:4700:4700::1111]/'), true);
  assert.equal(isSafePublicHttpsUrl('https://[64:ff9b::1.1.1.1]/'), true);
});

test('JSON schemas: all 6 schemas load cleanly and validate positive and negative fixtures', () => {
  const { index, issues } = loadSchemas(SCHEMAS_DIR);
  assert.deepEqual(issues, []);
  assert.equal(index.byFile.size, SCHEMA_FILES.length);

  // Positive checks
  const resEntry = index.byFile.get('resource.schema.json');
  const snapEntry = index.byFile.get('catalog.snapshot.schema.json');
  const regEntry = index.byFile.get('sources.registry.schema.json');
  const kitEntry = index.byFile.get('kit.schema.json');
  const trackEntry = index.byFile.get('track.schema.json');
  const verEntry = index.byFile.get('version.schema.json');

  const validRes = makeSyntheticResource();
  assert.deepEqual(validateAgainstSchema(validRes, resEntry.schema, index, 'resource', resEntry.dir), []);

  const validSnap = makeSyntheticSnapshot({ resources: [validRes] });
  assert.deepEqual(validateAgainstSchema(validSnap, snapEntry.schema, index, 'snapshot', snapEntry.dir), []);

  assert.deepEqual(
    validateAgainstSchema(makeSyntheticSourceRegistry(), regEntry.schema, index, 'registry', regEntry.dir),
    []
  );
  assert.deepEqual(validateAgainstSchema(makeSyntheticKit(), kitEntry.schema, index, 'kit', kitEntry.dir), []);
  assert.deepEqual(validateAgainstSchema(makeSyntheticTrack(), trackEntry.schema, index, 'track', trackEntry.dir), []);
  assert.deepEqual(
    validateAgainstSchema(
      {
        catalog_version: 0,
        generated_at: '2026-11-28T00:00:00Z',
        last_success_at: null,
        pipeline_status: 'ok'
      },
      verEntry.schema,
      index,
      'version',
      verEntry.dir
    ),
    []
  );

  // Negative schema checks
  const extraPropRes = { ...makeSyntheticResource(), unexpected_field: true };
  assert.ok(validateAgainstSchema(extraPropRes, resEntry.schema, index, 'resource', resEntry.dir).length > 0);

  const httpUrlRes = makeSyntheticResource({ canonical_url: 'http://github.com/synthetic-org/tool' });
  assert.ok(validateAgainstSchema(httpUrlRes, resEntry.schema, index, 'resource', resEntry.dir).length > 0);

  const badSlugRes = makeSyntheticResource({ slug: 'Invalid_Slug!' });
  assert.ok(validateAgainstSchema(badSlugRes, resEntry.schema, index, 'resource', resEntry.dir).length > 0);

  const badSnapDate = makeSyntheticSnapshot({ generated_at: 'yesterday' });
  assert.ok(validateAgainstSchema(badSnapDate, snapEntry.schema, index, 'snapshot', snapEntry.dir).length > 0);
});

test('validateFreebies: passes on the live seed snapshot and fails on tampered snapshot/version/placeholders/ineligible records', () => {
  const repoResult = validateFreebies(ROOT);
  assert.equal(repoResult.ok, true, `Repo validation failed: ${repoResult.issues.join('; ')}`);
  assert.equal(repoResult.schemasChecked, 10);
  assert.ok(repoResult.activeResources >= 100, `Expected at least 100 eligible entries, got ${repoResult.activeResources}`);

  // Negative test in isolated temp directory
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-val-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'docs', 'freebies', 'schemas'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'data', 'freebies'), { recursive: true });
    for (const f of SCHEMA_FILES) {
      fs.copyFileSync(path.join(SCHEMAS_DIR, f), path.join(tmpDir, 'docs', 'freebies', 'schemas', f));
    }

    const badRes = makeSyntheticResource({
      title: 'TODO replace title',
      access: { class: 'paid_only' }
    });
    const badSnap = makeSyntheticSnapshot({
      catalog_version: 2,
      counts: {
        active: 99,
        fetched: null,
        observed: null,
        qualified: null,
        held: null,
        quarantined: null,
        withdrawn: 0,
        expired: 0,
        first_published: null,
        updated: null,
        replayed: null
      },
      resources: [badRes]
    });
    fs.writeFileSync(path.join(tmpDir, 'data', 'freebies', 'catalog.snapshot.json'), JSON.stringify(badSnap));
    fs.writeFileSync(
      path.join(tmpDir, 'data', 'freebies', 'version.json'),
      JSON.stringify({
        catalog_version: 1,
        generated_at: '2026-11-28T00:00:00Z',
        last_success_at: null,
        pipeline_status: 'ok'
      })
    );

    const failRes = validateFreebies(tmpDir);
    assert.equal(failRes.ok, false);
    assert.ok(failRes.issues.some((i) => i.includes('version.json mismatch')));
    assert.ok(failRes.issues.some((i) => i.includes('counts.active')));
    assert.ok(failRes.issues.some((i) => i.includes('failed isPublicEligible')));
    assert.ok(failRes.issues.some((i) => i.includes('placeholder text')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('build-site.cjs: supports layout:river, optional fields, noindex sitemap exclusion, and cleans only build/freebies', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-build-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'src', 'freebies'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'build', 'freebies', 'stale-dir'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'build', 'assets'), { recursive: true });

    fs.copyFileSync(path.join(ROOT, 'scripts', 'build-site.cjs'), path.join(tmpDir, 'scripts', 'build-site.cjs'));
    fs.copyFileSync(path.join(ROOT, 'src', 'contact.cjs'), path.join(tmpDir, 'src', 'contact.cjs'));
    fs.copyFileSync(path.join(ROOT, 'src', 'fonts.css'), path.join(tmpDir, 'src', 'fonts.css'));
    fs.copyFileSync(path.join(ROOT, 'src', 'site.css'), path.join(tmpDir, 'src', 'site.css'));
    fs.copyFileSync(path.join(ROOT, 'src', 'site.js'), path.join(tmpDir, 'src', 'site.js'));

    // Sentinel media in build/ must survive; stale file in build/freebies/ must be cleaned
    fs.writeFileSync(path.join(tmpDir, 'build', 'use-01.webp'), 'sentinel-media');
    fs.writeFileSync(path.join(tmpDir, 'build', 'freebies', 'stale-dir', 'old.html'), 'stale');
    fs.writeFileSync(path.join(tmpDir, 'src', 'freebies', 'river.css'), '.river-root { color: #0b4f8a; }\n');
    fs.writeFileSync(path.join(tmpDir, 'src', 'freebies', 'river.js'), '/* river */\n');

    const mockPages = [
      { path: '/', title: 'Home', description: 'Home desc', body: '<h1>Home</h1>' },
      { path: '/404/', title: 'Not Found', description: '404 desc', body: '<h1>404</h1>' },
      {
        path: '/freebies/',
        title: 'AI Freebies River',
        titleSuffix: '',
        description: 'River desc',
        layout: 'river',
        css: ['/freebies/river.css'],
        js: ['/freebies/river.js'],
        ogImage: '/freebies/og/home.png',
        jsonLd: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'River' },
        headExtra: '<link rel="alternate" type="application/rss+xml" href="/freebies/feed.xml">',
        body: '<h1>Welcome to the River</h1>'
      },
      {
        path: '/freebies/r/expired-item/',
        title: 'Unavailable Resource',
        description: 'Withdrawn desc',
        layout: 'river',
        robots: 'noindex',
        jsonLd: null,
        body: '<h1>Unavailable</h1>'
      }
    ];
    fs.writeFileSync(
      path.join(tmpDir, 'src', 'pages.cjs'),
      `module.exports = ${JSON.stringify(mockPages)};\n`
    );

    execFileSync(process.execPath, [path.join(tmpDir, 'scripts', 'build-site.cjs')], {
      cwd: tmpDir,
      stdio: 'pipe'
    });

    // Existing media in build/ preserved; stale build/freebies/ removed
    assert.equal(fs.readFileSync(path.join(tmpDir, 'build', 'use-01.webp'), 'utf8'), 'sentinel-media');
    assert.equal(fs.existsSync(path.join(tmpDir, 'build', 'freebies', 'stale-dir', 'old.html')), false);

    // River assets copied
    assert.equal(fs.existsSync(path.join(tmpDir, 'build', 'freebies', 'river.css')), true);
    assert.equal(fs.existsSync(path.join(tmpDir, 'build', 'freebies', 'river.js')), true);

    // River home HTML assertions
    const riverHomeHtml = fs.readFileSync(path.join(tmpDir, 'build', 'freebies', 'index.html'), 'utf8');
    assert.ok(riverHomeHtml.includes('<title>AI Freebies River</title>'));
    assert.ok(riverHomeHtml.includes('<body class="river-layout">'));
    assert.ok(riverHomeHtml.includes('<header class="river-header">'));
    assert.ok(riverHomeHtml.includes('<main id="main"><h1>Welcome to the River</h1></main>'));
    assert.ok(riverHomeHtml.includes('href="/freebies/river.css?v=20260923"'));
    assert.ok(riverHomeHtml.includes('src="/freebies/river.js?v=20260923" defer'));
    assert.ok(riverHomeHtml.includes('content="https://cyrusalcala.com/freebies/og/home.png"'));
    assert.ok(riverHomeHtml.includes('"@type":"CollectionPage"'));
    assert.ok(riverHomeHtml.includes('<link rel="alternate" type="application/rss+xml" href="/freebies/feed.xml">'));

    // Unavailable noindex HTML assertions
    const unavailHtml = fs.readFileSync(path.join(tmpDir, 'build', 'freebies', 'r', 'expired-item', 'index.html'), 'utf8');
    assert.ok(unavailHtml.includes('<meta name="robots" content="noindex">'));
    assert.equal(unavailHtml.includes('application/ld+json'), false);

    // Sitemap excludes 404 and noindex page, includes /freebies/
    const sitemap = fs.readFileSync(path.join(tmpDir, 'build', 'sitemap.xml'), 'utf8');
    assert.ok(sitemap.includes('https://cyrusalcala.com/freebies/'));
    assert.equal(sitemap.includes('/freebies/r/expired-item/'), false);
    assert.equal(sitemap.includes('/404/'), false);

    // _headers includes scoped /freebies/* CSP
    const headers = fs.readFileSync(path.join(tmpDir, 'build', '_headers'), 'utf8');
    assert.ok(headers.includes('/freebies/*'));
    assert.ok(headers.includes("Content-Security-Policy: default-src 'self'; script-src 'self';"));
    assert.ok(headers.includes('/freebies/data/version.json'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('regression (Challenger 1): contributor.url SSRF, inverted event range, calendar-strict dates, prose placeholders, and unavailable collisions', () => {
  const now = new Date('2026-11-28T12:00:00Z');

  // 1. contributor.url SSRF rejected by explainEligibility
  const badContributorRes = makeSyntheticResource({
    contributor: { name: 'Metadata', url: 'https://169.254.169.254/latest/meta-data/' }
  });
  const contribEval = explainEligibility(badContributorRes, now);
  assert.equal(contribEval.eligible, false);
  assert.ok(contribEval.reasons.includes('unsafe_contributor_url'));

  // 2. Inverted event range (ends_at <= starts_at) rejected
  const invertedEventRes = makeSyntheticResource({
    access: { class: 'time_limited_event' },
    event: { starts_at: '2026-12-20T00:00:00Z', ends_at: '2026-12-10T00:00:00Z' }
  });
  const eventEval = explainEligibility(invertedEventRes, now);
  assert.equal(eventEval.eligible, false);
  assert.ok(eventEval.reasons.includes('invalid_event_range'));

  // 3. Calendar-strict ISO-8601 date-time validation (reject rollover dates, accept valid leap day)
  const { index } = loadSchemas(SCHEMAS_DIR);
  const snapEntry = index.byFile.get('catalog.snapshot.schema.json');
  for (const badDate of [
    '2026-02-30T00:00:00Z',
    '2026-02-29T00:00:00Z',
    '2026-04-31T00:00:00Z',
    '2026-11-28T25:00:00Z'
  ]) {
    const errs = validateAgainstSchema(
      makeSyntheticSnapshot({ generated_at: badDate }),
      snapEntry.schema,
      index,
      'snapshot',
      snapEntry.dir
    );
    assert.ok(errs.length > 0, `expected invalid calendar date rejected: ${badDate}`);
  }
  assert.deepEqual(
    validateAgainstSchema(
      makeSyntheticSnapshot({ generated_at: '2024-02-29T00:00:00Z' }),
      snapEntry.schema,
      index,
      'snapshot',
      snapEntry.dir
    ),
    []
  );

  // 4. validateFreebies: prose example.com, unavailable/changes placeholder scan, contributor.url, and unavailable slug/ID collision
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-reg-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'docs', 'freebies', 'schemas'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'data', 'freebies'), { recursive: true });
    for (const f of SCHEMA_FILES) {
      fs.copyFileSync(path.join(SCHEMAS_DIR, f), path.join(tmpDir, 'docs', 'freebies', 'schemas', f));
    }

    const activeRes = makeSyntheticResource({
      stable_id: 'github:repo:900001',
      slug: 'shared-slug',
      summary: 'See https://example.com for more info.',
      contributor: { name: 'Bad', url: 'https://169.254.169.254/latest/meta-data/' }
    });
    const snap = makeSyntheticSnapshot({
      resources: [activeRes],
      unavailable: [
        {
          stable_id: 'github:repo:900001',
          slug: 'shared-slug',
          title: 'Visit example.org for details.',
          reason: 'withdrawn',
          alternative_stable_id: null,
          at: '2026-11-28T00:00:00Z'
        },
        {
          stable_id: 'github:repo:900002',
          slug: 'unavail-dup',
          title: 'Valid title',
          reason: 'expired',
          alternative_stable_id: null,
          at: '2026-11-28T00:00:00Z'
        },
        {
          stable_id: 'github:repo:900002',
          slug: 'unavail-dup',
          title: 'Another valid title',
          reason: 'expired',
          alternative_stable_id: null,
          at: '2026-11-28T00:00:00Z'
        }
      ],
      changes: [
        {
          stable_id: 'github:repo:todo-change',
          action: 'published',
          at: '2026-11-28T00:00:00Z',
          catalog_version: 1
        }
      ]
    });
    fs.writeFileSync(path.join(tmpDir, 'data', 'freebies', 'catalog.snapshot.json'), JSON.stringify(snap));
    fs.writeFileSync(
      path.join(tmpDir, 'data', 'freebies', 'version.json'),
      JSON.stringify({
        catalog_version: 1,
        generated_at: '2026-11-28T00:00:00Z',
        last_success_at: '2026-11-28T00:00:00Z',
        pipeline_status: 'ok'
      })
    );

    const res = validateFreebies(tmpDir);
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((i) => i.includes('unsafe_contributor_url') || i.includes('contributor.url is not a safe')));
    assert.ok(res.issues.some((i) => i.includes('snapshot.resources[0].summary: placeholder text detected')));
    assert.ok(res.issues.some((i) => i.includes('snapshot.unavailable[0].title: placeholder text detected')));
    assert.ok(res.issues.some((i) => i.includes('snapshot.changes[0].stable_id: placeholder text detected')));
    assert.ok(res.issues.some((i) => i.includes('snapshot.unavailable[0]: duplicate or colliding slug "shared-slug"')));
    assert.ok(res.issues.some((i) => i.includes('snapshot.unavailable[0]: duplicate or colliding stable_id "github:repo:900001"')));
    assert.ok(res.issues.some((i) => i.includes('snapshot.unavailable[2]: duplicate or colliding slug "unavail-dup"')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('regression (Challenger 2 F-CHAL2-01): escapes river head metadata while leaving non-river portfolio pages untouched', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'river-esc-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'build'), { recursive: true });

    fs.copyFileSync(path.join(ROOT, 'scripts', 'build-site.cjs'), path.join(tmpDir, 'scripts', 'build-site.cjs'));
    fs.copyFileSync(path.join(ROOT, 'src', 'contact.cjs'), path.join(tmpDir, 'src', 'contact.cjs'));
    fs.copyFileSync(path.join(ROOT, 'src', 'fonts.css'), path.join(tmpDir, 'src', 'fonts.css'));
    fs.copyFileSync(path.join(ROOT, 'src', 'site.css'), path.join(tmpDir, 'src', 'site.css'));
    fs.copyFileSync(path.join(ROOT, 'src', 'site.js'), path.join(tmpDir, 'src', 'site.js'));

    const mockPages = [
      { path: '/', title: 'Portfolio & Systems', description: 'Design & Code', body: '<h1>Home</h1>' },
      { path: '/404/', title: 'Not Found', description: '404', body: '<h1>404</h1>' },
      {
        path: '/freebies/edge/',
        title: 'Edge "Title" <Test> & \'Single\'',
        titleSuffix: ' | Custom',
        description: 'Desc with "quotes" & <tag> \'single\'',
        layout: 'river',
        ogImage: '/freebies/og/test"img.png',
        body: '<h1>Edge</h1>'
      }
    ];
    fs.writeFileSync(path.join(tmpDir, 'src', 'pages.cjs'), `module.exports = ${JSON.stringify(mockPages)};\n`);

    execFileSync(process.execPath, [path.join(tmpDir, 'scripts', 'build-site.cjs')], {
      cwd: tmpDir,
      stdio: 'pipe'
    });

    const portfolioHtml = fs.readFileSync(path.join(tmpDir, 'build', 'index.html'), 'utf8');
    assert.ok(portfolioHtml.includes('<title>Portfolio & Systems — Cyrus Alcala</title>'));
    assert.ok(portfolioHtml.includes('<meta name="description" content="Design & Code">'));

    const riverHtml = fs.readFileSync(path.join(tmpDir, 'build', 'freebies', 'edge', 'index.html'), 'utf8');
    assert.ok(riverHtml.includes('<title>Edge "Title" &lt;Test&gt; &amp; \'Single\' | Custom</title>'));
    assert.ok(riverHtml.includes('<meta name="description" content="Desc with &quot;quotes&quot; &amp; &lt;tag&gt; &#39;single&#39;">'));
    assert.ok(riverHtml.includes('<meta property="og:title" content="Edge &quot;Title&quot; &lt;Test&gt; &amp; &#39;Single&#39; | Custom">'));
    assert.ok(riverHtml.includes('<meta property="og:description" content="Desc with &quot;quotes&quot; &amp; &lt;tag&gt; &#39;single&#39;">'));
    assert.ok(riverHtml.includes('<meta property="og:image" content="https://cyrusalcala.com/freebies/og/test&quot;img.png">'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
