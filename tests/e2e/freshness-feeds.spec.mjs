import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  MOBILE_VIEWPORTS,
  VIEWPORT_DIMENSIONS,
  fetchCatalogIndex,
  fetchVersionJson,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

const extractResources = (data) => (Array.isArray(data) ? data : (data?.resources || data?.items || []));

const toLocalUrl = (absoluteOrRelative) => {
  if (!absoluteOrRelative) return '';
  if (absoluteOrRelative.startsWith('https://cyrusalcala.com')) {
    return absoluteOrRelative.replace('https://cyrusalcala.com', BASE_URL);
  }
  return absoluteOrRelative;
};

const DATE_WORD_RE =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|202[4-9])\b/i;

const ERROR_IGNORE_PATTERNS = [/Failed to load resource|status of 50[03]|net::ERR_FAILED/i];

test.describe('Tier 1 — Freshness, Feeds & SEO Parity (Real Built Data)', () => {
  test('T1.1 version.json & catalog.json schema + real active count & Today\'s Flow parity', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    const version = await fetchVersionJson(request);
    expect(Number.isInteger(version.catalog_version)).toBe(true);
    expect(Number.isNaN(Date.parse(version.generated_at))).toBe(false);
    expect(
      version.last_success_at === null || !Number.isNaN(Date.parse(version.last_success_at))
    ).toBe(true);
    expect(['ok', 'stale', 'paused', 'degraded']).toContain(version.pipeline_status);

    const catalogData = await fetchCatalogIndex(request);
    const resources = extractResources(catalogData);
    expect(resources.length).toBeGreaterThan(0);

    await page.goto('/freebies/');
    await assertNoForbiddenMockupArtifacts(page);
    const homeText = await page.locator('main').innerText();
    expect(homeText).toContain(String(resources.length));

    const todaysFlowHeading = page.getByRole('heading', { name: /today['’]?s flow/i }).first();
    await expect(todaysFlowHeading).toBeVisible();
    const todaysFlowSection = page.locator('section').filter({ has: todaysFlowHeading }).first();

    // Count distinct cards or distinct resource links (avoid nested element double-counting)
    const flowCards = todaysFlowSection.locator('article, [data-flow-item], [data-resource-card]');
    const cardCount = await flowCards.count();
    const distinctHrefs = await todaysFlowSection.locator('a[href*="/freebies/r/"]').evaluateAll((els) =>
      [...new Set(els.map((a) => a.getAttribute('href')).filter(Boolean))]
    );
    const itemCount = cardCount > 0 ? cardCount : distinctHrefs.length;

    if (itemCount > 0) {
      expect(itemCount).toBeGreaterThanOrEqual(1);
      expect(itemCount).toBeLessThanOrEqual(3);
      const sectionText = await todaysFlowSection.innerText();
      expect(sectionText).toMatch(DATE_WORD_RE);
    } else {
      const sectionText = await todaysFlowSection.innerText();
      expect(sectionText).toMatch(/quiet|no new|evergreen|check back/i);
    }

    await expect(todaysFlowSection.locator('a[href*="/freebies/latest"]').first()).toBeVisible();

    await page.goto('/freebies/catalog/');
    await assertNoForbiddenMockupArtifacts(page);
    const catalogText = await page.locator('main').innerText();
    expect(catalogText).toContain(String(resources.length));

    await checkErrors();
  });

  test('T1.2 ETag & If-None-Match 304 Not Modified on version.json and catalog.json (F38)', async ({ request }) => {
    for (const endpoint of ['/freebies/data/version.json', '/freebies/data/catalog.json']) {
      const firstRes = await request.get(endpoint);
      expect(firstRes.status()).toBe(200);
      const etag = firstRes.headers()['etag'];
      expect(etag, `${endpoint} must return an ETag header`).toBeTruthy();

      const conditionalRes = await request.get(endpoint, {
        headers: { 'If-None-Match': etag },
      });
      expect(conditionalRes.status(), `${endpoint} must return 304 for matching If-None-Match`).toBe(304);
    }
  });

  test('T1.3 Returning-visitor localStorage diff against real catalog.json', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);
    const catalogData = await fetchCatalogIndex(request);
    const resources = extractResources(catalogData);
    expect(resources.length).toBeGreaterThan(0);

    let externalCalls = 0;
    page.on('request', (req) => {
      if (!req.url().startsWith(BASE_URL) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        externalCalls += 1;
      }
    });

    await page.goto('/freebies/latest/');
    await page.waitForLoadState('networkidle');

    // Seed older last-seen version/date in localStorage without mocking catalog.json
    await page.evaluate((currentVersion) => {
      for (const k of Object.keys(localStorage)) {
        if (/version|last_seen|freebies|river/i.test(k)) {
          const raw = localStorage.getItem(k) || '';
          if (/^\d+$/.test(raw.trim())) {
            localStorage.setItem(k, String(Math.max(0, Number(raw) - 1)));
          } else if (raw.trim().startsWith('{')) {
            try {
              const parsed = JSON.parse(raw);
              if (typeof parsed.catalog_version === 'number') {
                parsed.catalog_version = Math.max(0, parsed.catalog_version - 1);
              }
              if (parsed.last_seen_at || parsed.seen_at) {
                parsed.last_seen_at = '2024-01-01T00:00:00Z';
                parsed.seen_at = '2024-01-01T00:00:00Z';
              }
              localStorage.setItem(k, JSON.stringify(parsed));
            } catch {
              // ignore
            }
          }
        }
      }
      if (currentVersion > 0) {
        localStorage.setItem('river_last_seen_version', String(currentVersion - 1));
      }
    }, baseVersion.catalog_version);

    await page.goto('/freebies/');
    await assertSingleH1AndMainLandmark(page);

    if (baseVersion.catalog_version > 0 || (Array.isArray(catalogData.changes) && catalogData.changes.length > 0)) {
      const diffSection = page.locator('main').getByText(/since your last visit|what changed|new since/i).first();
      await expect(diffSection).toBeVisible();
    } else {
      const homeText = await page.locator('main').innerText();
      expect(homeText).toMatch(DATE_WORD_RE);
    }

    expect(externalCalls).toBe(0);
    await checkErrors();
  });

  test('T1.4 feed.xml RSS validity, XML Content-Type, non-empty items & eligibility parity', async ({ request }) => {
    const catalogData = await fetchCatalogIndex(request);
    const resources = extractResources(catalogData);
    expect(resources.length).toBeGreaterThan(0);
    const validSlugs = new Set(resources.map((r) => r.slug).filter(Boolean));

    const res = await request.get('/freebies/feed.xml');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type'] || '').toMatch(/xml/i);

    const xml = await res.text();
    expect(xml).toMatch(/<rss|<feed/);
    expect(xml).toContain('<title>');
    expect(xml).toContain('<link>');
    expect(xml).toMatch(/<pubDate>|<updated>/);
    expect(xml).toContain('https://cyrusalcala.com/freebies/');
    expect(xml).not.toMatch(/<script\b/i);
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/);

    const itemMatches = xml.match(/<(?:item|entry)\b/gi) || [];
    expect(itemMatches.length).toBeGreaterThan(0);

    const resourceLinks = [...xml.matchAll(/https:\/\/cyrusalcala\.com\/freebies\/r\/([a-z0-9-]+)\/?/gi)];
    for (const match of resourceLinks) {
      expect(validSlugs.has(match[1])).toBe(true);
    }
  });

  test('T1.5 /freebies/latest/ release radar & /freebies/recap/ weekly digest', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const route of ['/freebies/latest/', '/freebies/recap/']) {
      const res = await page.goto(route);
      expect(res?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(page);
      await assertNoForbiddenMockupArtifacts(page);
      const text = await page.locator('main').innerText();
      expect(text).toMatch(DATE_WORD_RE);
      expect(text).toMatch(/\b(?:new|updated|published|highlight|evergreen)\b/i);
    }

    await page.goto('/freebies/latest/');
    const detailLink = page.locator('main a[href*="/freebies/r/"]').first();
    await expect(detailLink).toBeVisible();
    const href = await detailLink.getAttribute('href');
    const detailRes = await page.goto(href);
    expect(detailRes?.status()).toBe(200);

    await checkErrors();
  });

  test('T1.6 Canonical, OG tags/images, sitemap.xml, robots.txt', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalogData = await fetchCatalogIndex(request);
    const resources = extractResources(catalogData);
    expect(resources.length).toBeGreaterThan(0);

    await page.goto('/freebies/collections/');
    const kitHref = await page.locator('main a[href^="/freebies/kits/"]:not([href="/freebies/kits/"])').first().getAttribute('href');
    expect(kitHref).toBeTruthy();

    const routesToAudit = [
      '/freebies/',
      kitHref,
      `/freebies/r/${resources[0].slug}/`,
    ];

    for (const route of routesToAudit) {
      await page.goto(route);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical).toBe(`https://cyrusalcala.com${route}`);
      expect((await page.title()).trim().length).toBeGreaterThan(3);

      const desc = await page.locator('meta[name="description"]').getAttribute('content');
      expect(desc?.trim().length).toBeGreaterThan(10);

      const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content');
      const ogDesc = await page.locator('meta[property="og:description"]').getAttribute('content');
      const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content');
      const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');

      expect(ogTitle?.trim().length).toBeGreaterThan(3);
      expect(ogDesc?.trim().length).toBeGreaterThan(10);
      expect(ogUrl).toBe(`https://cyrusalcala.com${route}`);
      expect(ogImage).toMatch(/^https?:\/\//);

      const imgRes = await request.get(toLocalUrl(ogImage));
      expect(imgRes.status()).toBe(200);
      expect(imgRes.headers()['content-type']).toMatch(/^image\//);
    }

    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toMatch(/Sitemap:\s*https:\/\/cyrusalcala\.com\/sitemap\.xml/i);

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('https://cyrusalcala.com/freebies/');
    expect(sitemapXml).not.toContain('/404/');

    await checkErrors();
  });
});

test.describe('Tier 2 — Simulated Polling, Degradation, Error Recovery & Mobile/A11y', () => {
  test('T2.1 Foreground polling + "New discoveries available" preserving scroll, search & focus', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);

    await page.clock.install();
    let bumped = false;
    let bumpedPollServed = false;
    await page.route('**/freebies/data/version.json**', async (route) => {
      if (bumped) bumpedPollServed = true;
      const payload = bumped
        ? {
            ...baseVersion,
            catalog_version: baseVersion.catalog_version + 1,
            generated_at: new Date(Date.now() + 90_000).toISOString(),
            last_success_at: new Date(Date.now() + 90_000).toISOString(),
          }
        : baseVersion;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
    });

    await page.goto('/freebies/catalog/');
    const searchBox = page.locator('main input[type="search"], main input[name="q"]').first();
    await expect(searchBox).toBeVisible();
    await searchBox.focus();
    await searchBox.fill('video');
    await expect(page).toHaveURL(/[?&]q=video/);
    await page.evaluate(() => document.fonts.ready);

    await page.evaluate(() => window.scrollTo(0, 400));
    const canScroll = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    if (canScroll) {
      expect(scrollBefore).toBeGreaterThan(0);
    }
    const boxBefore = await searchBox.boundingBox();

    bumped = true;
    await page.clock.fastForward(130_000);
    await expect.poll(async () => {
      if (!bumpedPollServed) await page.clock.fastForward(1000);
      return bumpedPollServed;
    }, { timeout: 8000 }).toBe(true);

    const updateBanner = page.locator('[role="status"], [aria-live], .status-banner, [data-pipeline-status], button, a')
      .filter({ hasText: /new discoveries available/i })
      .first();
    await expect(updateBanner).toBeVisible();

    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await expect(searchBox).toHaveValue('video');
    expect(await searchBox.evaluate((el) => document.activeElement === el)).toBe(true);
    const boxAfter = await searchBox.boundingBox();
    expect(Math.abs((boxAfter?.y || 0) - (boxBefore?.y || 0))).toBeLessThanOrEqual(2);

    await page.route((url) => url.pathname === '/freebies/catalog/', async (route) => {
      const original = await route.fetch();
      const html = (await original.text()).replace(
        `data-catalog-version="${baseVersion.catalog_version}"`,
        `data-catalog-version="${baseVersion.catalog_version + 1}"`
      );
      await route.fulfill({ response: original, body: html });
    });
    const nextVersion = baseVersion.catalog_version + 1;
    const index = await fetchCatalogIndex(request);
    await page.route('**/freebies/data/catalog.json', (route) =>
      route.fulfill({ json: { ...index, catalog_version: nextVersion } })
    );
    const [reloadedIndex] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === '/freebies/data/catalog.json'),
      page.getByRole('button', { name: 'Refresh page' }).click()
    ]);
    expect((await reloadedIndex.json()).catalog_version).toBe(nextVersion);
    await expect(page.locator('[data-river-update-slot]')).toHaveAttribute('data-catalog-version', String(nextVersion));
    await expect(page.locator('[role="status"], [aria-live], .status-banner, [data-pipeline-status], button, a').filter({ hasText: /new discoveries available/i })).toHaveCount(0);

    await checkErrors();
  });

  test('T2.2 stale pipeline status banner scoped to status region while LKG catalog remains browsable', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);

    await page.route('**/freebies/data/version.json**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...baseVersion,
          pipeline_status: 'stale',
          last_success_at: '2026-11-20T00:00:00Z',
        }),
      });
    });

    await page.goto('/freebies/catalog/');
    const staleNotice = page.locator('[role="status"], [aria-live], .status-banner, [data-pipeline-status]')
      .filter({ hasText: /stale|degraded|cached|out of date|unavailable/i })
      .first();
    await expect(staleNotice).toBeVisible();
    expect(await page.locator('main a[href*="/freebies/r/"]').count()).toBeGreaterThan(0);

    await checkErrors();
  });

  test('T2.3 degraded & paused pipeline statuses show scoped status banner and keep LKG catalog usable', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);

    for (const status of ['degraded', 'paused']) {
      await page.unroute('**/freebies/data/version.json**');
      await page.route('**/freebies/data/version.json**', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ...baseVersion, pipeline_status: status }),
        });
      });

      await page.goto('/freebies/catalog/');
      const statusBanner = page.locator('[role="status"], [aria-live], .status-banner, [data-pipeline-status]')
        .filter({ hasText: new RegExp(status, 'i') })
        .first();
      await expect(statusBanner).toBeVisible();
      expect(await page.locator('main a[href*="/freebies/r/"]').count()).toBeGreaterThan(0);
    }

    await checkErrors();
  });

  test('T2.4 Network error (500) & manual Retry recovery clears banner on 200', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, { ignore: ERROR_IGNORE_PATTERNS });
    const baseVersion = await fetchVersionJson(request);

    let failMode = true;
    let recovered200 = false;
    await page.route('**/freebies/data/version.json**', async (route) => {
      if (failMode) {
        await route.fulfill({ status: 500, contentType: 'text/plain', body: 'Server Error' });
      } else {
        recovered200 = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(baseVersion),
        });
      }
    });

    await page.goto('/freebies/catalog/');
    const errorBanner = page.locator('[role="status"], [role="alert"], [aria-live], .status-banner, [data-pipeline-status]')
      .filter({ hasText: /error|unavailable|failed|retry|offline/i })
      .first();
    await expect(errorBanner).toBeVisible();

    const retryBtn = page.getByRole('button', { name: /retry|try again|check again/i }).first();
    await expect(retryBtn).toBeVisible();

    failMode = false;
    await retryBtn.click();
    await expect.poll(() => recovered200, { timeout: 8000 }).toBe(true);
    await expect(retryBtn).not.toBeVisible();
    await expect(page.locator('main a[href*="/freebies/r/"]').first()).toBeVisible();

    await checkErrors();
  });

  test('T2.5 Hidden tab pauses polling and visibilitychange resumes check', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);

    await page.clock.install();
    let requests = 0;
    await page.route('**/freebies/data/version.json**', async (route) => {
      requests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(baseVersion),
      });
    });

    await page.goto('/freebies/catalog/');
    await page.clock.fastForward(500);
    await expect(page.locator('main')).toBeVisible();
    const baselineRequests = requests;

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await page.clock.fastForward(190_000);
    await expect.poll(() => requests, { timeout: 2000 }).toBe(baselineRequests);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.fastForward(5000);
    await expect.poll(async () => {
      if (requests <= baselineRequests) await page.clock.fastForward(1000);
      return requests;
    }, { timeout: 8000 }).toBeGreaterThan(baselineRequests);

    await checkErrors();
  });

  test('T2.6 Corrupt/future localStorage resilience, unchanged version quiet state & simulated returning diff', async ({ page, request, browser }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);
    const catalogData = await fetchCatalogIndex(request);
    const resources = extractResources(catalogData);
    expect(resources.length).toBeGreaterThan(0);

    await page.clock.install();
    await page.addInitScript(() => {
      const keys = ['river_last_seen_v1'];
      for (const k of keys) {
        try {
          localStorage.setItem(k, '{broken-json');
        } catch {
          // ignore
        }
      }
      localStorage.setItem('river_last_seen_version', '999999');
    });

    await page.route('**/freebies/data/version.json**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(baseVersion),
      });
    });

    await page.goto('/freebies/');
    await page.clock.fastForward(130_000);
    await expect(page.getByText(/new discoveries available/i)).toHaveCount(0);

    // Phase 2: simulated returning-visitor diff in an isolated context so Phase 1's addInitScript never re-corrupts localStorage
    const returnCtx = await browser.newContext({ baseURL: BASE_URL });
    const returnPage = await returnCtx.newPage();
    const checkReturnErrors = assertNoConsoleOrPageErrors(returnPage);
    try {
      let phase = 'first';
      const firstVersion = Math.max(1, baseVersion.catalog_version);
      const nextVersion = firstVersion + 1;
      await returnPage.route('**/freebies/data/version.json**', async (route) => {
        const payload = phase === 'first'
          ? { ...baseVersion, catalog_version: firstVersion }
          : {
              ...baseVersion,
              catalog_version: nextVersion,
              generated_at: new Date(Date.now() + 3600_000).toISOString(),
              last_success_at: new Date(Date.now() + 3600_000).toISOString(),
            };
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(payload),
        });
      });

      await returnPage.goto('/freebies/latest/');
      await returnPage.waitForLoadState('networkidle');

      phase = 'returning';
      await returnPage.route('**/freebies/', async (route) => {
        const original = await route.fetch();
        const html = (await original.text()).replace(
          `data-catalog-version="${baseVersion.catalog_version}"`,
          `data-catalog-version="${nextVersion}"`
        );
        await route.fulfill({ response: original, body: html });
      });

      await returnPage.goto('/freebies/');
      await expect(returnPage.locator('main').getByText(/since your last visit|what changed|new since/i).first()).toBeVisible();

      await returnPage.goto('/freebies/latest/');
      await assertSingleH1AndMainLandmark(returnPage);

      await checkReturnErrors();
    } finally {
      await returnCtx.close();
    }

    await checkErrors();
  });

  test('T2.7 Mobile (320, 360, 390, 430) & Axe scan on freshness/feed pages with update banner', async ({ page, request }) => {
    test.setTimeout(90_000);
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);

    await page.clock.install();
    let bumped = false;
    await page.route('**/freebies/data/version.json**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...baseVersion,
          catalog_version: bumped ? baseVersion.catalog_version + 1 : baseVersion.catalog_version,
        }),
      });
    });

    for (const width of MOBILE_VIEWPORTS) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[width]);
      for (const route of ['/freebies/latest/', '/freebies/recap/', '/freebies/']) {
        bumped = false;
        if (route === '/freebies/') {
          await Promise.all([
            page.waitForResponse((response) => new URL(response.url()).pathname === '/freebies/data/version.json'),
            page.goto(route, { waitUntil: 'networkidle' })
          ]);
          bumped = true;
          await page.clock.fastForward(130_000);
          await expect(page.getByText(/new discoveries available/i).first()).toBeVisible();
        } else {
          await page.goto(route);
        }
        await assertNoHorizontalOverflow(page);
        await assertMinimumTapTargets(
          page,
          'header.river-header a, header.river-header button, main#main a, main#main button',
          24
        );
      }
    }

    await page.setViewportSize(VIEWPORT_DIMENSIONS[1280]);
    for (const route of ['/freebies/latest/', '/freebies/recap/', '/freebies/']) {
      bumped = false;
      await page.goto(route);
      await runAxeScan(page, { tags: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
    }

    await checkErrors();
  });
});
