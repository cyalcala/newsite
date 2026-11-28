import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  fetchCatalogIndex,
  fetchVersionJson,
  discoverCollectionSlugs,
  discoverLabToolLinks,
  assertNoHorizontalOverflow,
  assertSingleH1AndMainLandmark,
  assertNoConsoleOrPageErrors,
} from './helpers/opaque.mjs';

const extractResources = (data) => (Array.isArray(data) ? data : (data?.resources || data?.items || []));

const toCollectionPath = (item) => {
  const raw = typeof item === 'string' ? item : (item?.href || item?.url || item?.slug || '');
  if (!raw) return '';
  if (raw.startsWith('http')) return new URL(raw).pathname;
  if (raw.startsWith('/')) return raw;
  return `/freebies/kits/${raw.replace(/^\//, '').replace(/\/$/, '')}/`;
};

const toLabPath = (item) => {
  const raw = typeof item === 'string' ? item : (item?.href || item?.url || item?.slug || '');
  if (!raw) return '';
  if (raw.startsWith('http')) return new URL(raw).pathname;
  if (raw.startsWith('/')) return raw;
  return `/freebies/lab/${raw.replace(/^\//, '').replace(/\/$/, '')}/`;
};

const readDownloadText = async (download) => {
  const stream = await download.createReadStream();
  if (!stream) return '';
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
};

const installClipboardSpy = async (page, context, varName = '__sharedCopied') => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.addInitScript((key) => {
    window[key] = null;
    const stubWrite = async (txt) => {
      window[key] = String(txt);
    };
    const stubRead = async () => window[key] || '';
    try {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    } catch {
      // ignore
    }
    try {
      if (navigator.clipboard) {
        const origWrite = navigator.clipboard.writeText?.bind(navigator.clipboard);
        try {
          Object.defineProperty(navigator.clipboard, 'writeText', {
            configurable: true,
            value: async (txt) => {
              window[key] = String(txt);
              if (origWrite) {
                try { await origWrite(txt); } catch { /* captured */ }
              }
            },
          });
          Object.defineProperty(navigator.clipboard, 'readText', {
            configurable: true,
            value: stubRead,
          });
          return;
        } catch {
          // fall through
        }
      }
      if (typeof Clipboard !== 'undefined' && Clipboard.prototype) {
        const protoOrig = Clipboard.prototype.writeText;
        Object.defineProperty(Clipboard.prototype, 'writeText', {
          configurable: true,
          value: async function (txt) {
            window[key] = String(txt);
            if (protoOrig) {
              try { await protoOrig.call(this, txt); } catch { /* captured */ }
            }
          },
        });
      } else {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: stubWrite, readText: stubRead },
        });
      }
    } catch {
      try {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: stubWrite, readText: stubRead },
        });
      } catch {
        // ignore
      }
    }
  }, varName);
};

const ERROR_IGNORE_PATTERNS = [/Failed to load resource|status of 50[03]|net::ERR_FAILED/i];

test.describe('Tier 3 — Pairwise Cross-Feature Integration', () => {
  test('1. Search + filter + URL query state + scroll + detail navigation + goBack() restoration', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/catalog/');

    const searchInput = page.locator('main input[type="search"], main input[name="q"]').first();
    await expect(searchInput).toBeVisible();
    await searchInput.fill('ai');
    await searchInput.press('Enter');
    await expect(page).toHaveURL(/[?&]q=ai/i);
    const urlBeforeFilter = page.url();

    const filterControl = page.locator('main select, main input[type="checkbox"]').first();
    await expect(filterControl).toBeVisible();
    const tag = await filterControl.evaluate((el) => el.tagName.toLowerCase());
    if (tag === 'select') {
      expect(await filterControl.locator('option').count()).toBeGreaterThan(1);
      await filterControl.selectOption({ index: 1 });
    } else {
      await filterControl.check();
    }

    await expect.poll(() => page.url(), { timeout: 5000 }).not.toBe(urlBeforeFilter);
    const filteredUrl = page.url();
    expect(filteredUrl).toMatch(/[?&]q=ai/i);

    await page.evaluate(() => window.scrollTo(0, 350));
    const canScroll = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    if (canScroll) {
      expect(scrollBefore).toBeGreaterThan(0);
    }

    const detailLink = page.locator('main a[href*="/freebies/r/"]').first();
    await expect(detailLink).toBeVisible();
    await detailLink.click();
    await expect(page).toHaveURL(/\/freebies\/r\/.+/);

    await page.goBack();
    await expect(page).toHaveURL(filteredUrl);
    await expect(page.locator('main input[type="search"], main input[name="q"]').first()).toHaveValue('ai');
    const scrollAfter = await page.evaluate(() => window.scrollY);
    expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(80);

    await checkErrors();
  });

  test('2. Bookmarks save across catalog/detail + /freebies/saved/ + JSON/text export + reload + Clear + reload empty', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThanOrEqual(2);

    await page.goto('/freebies/catalog/');
    const firstCardHref = (await page.locator('main a[href*="/freebies/r/"]').first().getAttribute('href')) || '';
    const firstSaveBtn = page.locator('main button').filter({ hasText: /save|bookmark/i }).first();
    await expect(firstSaveBtn).toBeVisible();
    await firstSaveBtn.click();

    const secondResource = resources.find((r) => !firstCardHref.includes(r.slug)) || resources[1];
    await page.goto(`/freebies/r/${secondResource.slug}/`);
    await page.getByRole('button', { name: /save|bookmark/i }).first().click();

    await page.goto('/freebies/saved/');
    const savedLinks = page.locator('main a[href*="/freebies/r/"]');
    expect(await savedLinks.count()).toBeGreaterThanOrEqual(2);

    const savedHrefs = await savedLinks.evaluateAll((els) => els.map((a) => a.getAttribute('href') || ''));
    const savedSlugs = savedHrefs
      .map((h) => h.match(/\/freebies\/r\/([a-z0-9-]+)\/?/i)?.[1])
      .filter(Boolean);
    expect(savedSlugs.length).toBeGreaterThanOrEqual(2);

    const savedTitles = await page.locator('main article h2, main article h3, main li h2, main li h3, main a[href*="/freebies/r/"]')
      .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()).filter(Boolean));
    expect(savedTitles.length).toBeGreaterThanOrEqual(2);

    const jsonBtn = page.getByRole('button', { name: /export.*json|json/i }).first();
    const [jsonDl] = await Promise.all([page.waitForEvent('download'), jsonBtn.click()]);
    const parsedJson = JSON.parse(await readDownloadText(jsonDl));
    const jsonSerialized = JSON.stringify(parsedJson);
    expect(jsonSerialized).toContain(secondResource.title);
    expect(jsonSerialized).toContain(secondResource.slug);
    for (const slug of savedSlugs.slice(0, 2)) {
      expect(jsonSerialized).toContain(slug);
    }

    const textBtn = page.getByRole('button', { name: /export.*(text|txt|markdown|md)|text/i }).first();
    const [textDl] = await Promise.all([page.waitForEvent('download'), textBtn.click()]);
    const textContent = await readDownloadText(textDl);
    expect(textContent).toContain(secondResource.title);
    expect(textContent).toContain(secondResource.slug);
    expect(textContent).toMatch(/https?:\/\/[^\s]+\/freebies\/r\/|\/freebies\/r\//);

    await page.reload();
    expect(await page.locator('main a[href*="/freebies/r/"]').count()).toBeGreaterThanOrEqual(2);

    await page.getByRole('button', { name: /clear|reset|remove all/i }).first().click();
    const confirmBtn = page.getByRole('button', { name: /confirm|yes, clear/i }).first();
    if ((await confirmBtn.count()) > 0 && (await confirmBtn.isVisible())) {
      await confirmBtn.click();
    }

    await page.reload();
    await expect(page.locator('main a[href*="/freebies/r/"]')).toHaveCount(0);

    await checkErrors();
  });

  test('3. Version polling with active search, focus, and scroll preserves state without shift', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);

    await page.clock.install();
    let bumped = false;
    let bumpedPollServed = false;
    await page.route('**/freebies/data/version.json**', async (route) => {
      if (bumped) bumpedPollServed = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...baseVersion,
          catalog_version: bumped ? baseVersion.catalog_version + 1 : baseVersion.catalog_version,
        }),
      });
    });

    await page.goto('/freebies/catalog/');
    const search = page.locator('main input[type="search"], main input[name="q"]').first();
    await search.focus();
    await search.fill('prompt');
    await page.evaluate(() => window.scrollTo(0, 320));
    const canScroll = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight);
    const scrollY = await page.evaluate(() => window.scrollY);
    if (canScroll) {
      expect(scrollY).toBeGreaterThan(0);
    }

    bumped = true;
    await page.clock.fastForward(130_000);
    await expect.poll(async () => {
      if (!bumpedPollServed) await page.clock.fastForward(1000);
      return bumpedPollServed;
    }, { timeout: 8000 }).toBe(true);

    await expect(page.getByText(/new discoveries available/i).first()).toBeVisible();
    await expect(search).toHaveValue('prompt');
    expect(await search.evaluate((el) => document.activeElement === el)).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);

    await checkErrors();
  });

  test('4. Outcome kit discovery -> Share/Copy <=2 interactions -> aria-live -> fresh context arrival', async ({ page, browser, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__sharedCopied');

    await page.goto('/freebies/collections/');
    const slugs = await discoverCollectionSlugs(page);
    const kitPath = slugs.map(toCollectionPath).find((p) => p.includes('/kits/')) ||
      await page.locator('main a[href*="/freebies/kits/"]').first().getAttribute('href');
    expect(kitPath).toBeTruthy();

    await page.goto(kitPath);
    await page.getByRole('button', { name: /share|copy link/i }).first().click();
    const copyOption = page.getByRole('button', { name: /copy link|copy url/i }).first();
    if ((await copyOption.count()) > 0 && (await copyOption.isVisible())) {
      await copyOption.click();
    }

    const live = page.locator('[aria-live], [role="status"]').filter({ hasText: /copied|link/i }).first();
    await expect(live).toBeVisible();

    const copiedUrl = await page.evaluate(() => window.__sharedCopied);
    expect(copiedUrl).toContain(kitPath);

    const coldCtx = await browser.newContext({ baseURL: BASE_URL });
    const coldPage = await coldCtx.newPage();
    try {
      const res = await coldPage.goto(kitPath);
      expect(res?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(coldPage);
      await expect(coldPage.getByText(/sign in|log in|create account/i)).toHaveCount(0);
    } finally {
      await coldCtx.close();
    }

    await checkErrors();
  });

  test('5. Journey <=3 recs per step -> "Explore more" filtered catalog -> resource detail 3 levels + verification -> safe external link', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/learn/');

    const sections = page.locator('main section');
    const sectionCount = await sections.count();
    expect(sectionCount).toBeGreaterThan(0);

    let totalStepCards = 0;
    for (let i = 0; i < sectionCount; i++) {
      const stepCards = sections.nth(i).locator('article, [data-recommendation], li:has(a[href*="/freebies/r/"])');
      const count = await stepCards.count();
      if (count > 0) {
        totalStepCards += count;
        expect(count).toBeLessThanOrEqual(3);
      }
    }
    expect(totalStepCards).toBeGreaterThan(0);

    const exploreMore = page.locator('main a[href*="/freebies/catalog"]').filter({ hasText: /explore more/i }).first();
    await expect(exploreMore).toBeVisible();
    await exploreMore.click();
    await expect(page).toHaveURL(/\/freebies\/catalog/);

    const detailLink = page.locator('main a[href*="/freebies/r/"]').first();
    await expect(detailLink).toBeVisible();
    await detailLink.click();
    await expect(page).toHaveURL(/\/freebies\/r\//);

    await assertSingleH1AndMainLandmark(page);
    const detailText = await page.locator('main').innerText();
    expect(detailText).toMatch(/discovered|source[-_ ]verified|editorially[-_ ]curated|hands[-_ ]on[-_ ]tested/i);
    expect(detailText).toMatch(/license|requirements|limitations|verification/i);

    const extLink = page.locator('main a[href^="https://"]').first();
    await expect(extLink).toBeVisible();
    const rel = (await extLink.getAttribute('rel')) || '';
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');

    await checkErrors();
  });

  test('6. prefers-reduced-motion + mobile 360x800 + mobile menu (Earn/Connect) + Escape + search submission', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 800 });

    await page.goto('/freebies/');
    await assertNoHorizontalOverflow(page);

    const menuBtn = page
      .locator('header button[aria-label*="menu" i], header summary, header button:has-text("Menu")')
      .first();
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.locator('header a[href*="/freebies/earn"]').first()).toBeVisible();
    await expect(page.locator('header a[href*="/freebies/connect"]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('header a[href*="/freebies/earn"]').first()).not.toBeVisible();

    const homeSearch = page.locator('main input[type="search"], main input[name="q"]').first();
    await homeSearch.fill('video');
    await homeSearch.press('Enter');
    await expect(page).toHaveURL(/\/freebies\/catalog\/?\?.*q=video/i);
    await assertNoHorizontalOverflow(page);

    await checkErrors();
  });

  test('7. Degraded/stale version.json + LKG catalog browsing + manual Retry recovery to ok', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, { ignore: ERROR_IGNORE_PATTERNS });
    const baseVersion = await fetchVersionJson(request);

    let mode = 'stale';
    let recovered200 = false;
    await page.route('**/freebies/data/version.json**', async (route) => {
      if (mode === 'error') {
        await route.fulfill({ status: 503, body: 'unavailable' });
      } else {
        if (mode === 'ok') recovered200 = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ...baseVersion, pipeline_status: mode }),
        });
      }
    });

    await page.goto('/freebies/catalog/');
    const staleBanner = page.locator('[role="status"], [role="alert"], [aria-live], .status-banner, [data-pipeline-status]')
      .filter({ hasText: /stale/i })
      .first();
    await expect(staleBanner).toBeVisible();
    expect(await page.locator('main a[href*="/freebies/r/"]').count()).toBeGreaterThan(0);

    mode = 'error';
    const checkBtn = page.getByRole('button', { name: /retry|refresh|check/i }).first();
    if ((await checkBtn.count()) > 0 && (await checkBtn.isVisible())) {
      await checkBtn.click();
    } else {
      await page.reload();
    }
    const retryBtn = page.getByRole('button', { name: /retry|try again|check/i }).first();
    await expect(retryBtn).toBeVisible();

    mode = 'ok';
    await retryBtn.click();
    await expect.poll(() => recovered200, { timeout: 8000 }).toBe(true);
    await expect(retryBtn).not.toBeVisible();
    await expect(staleBanner).not.toBeVisible();
    await expect(page.locator('main a[href*="/freebies/r/"]').first()).toBeVisible();

    await checkErrors();
  });

  test('8. Lab tool + sample + copy (aria-live) + navigation to /freebies/catalog/ and back cleanly', async ({ page, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__labPairwiseCopied');

    await page.goto('/freebies/lab/');
    const toolPaths = [...new Set((await discoverLabToolLinks(page)).map(toLabPath).filter(Boolean))];
    expect(toolPaths.length).toBe(6);

    await page.goto(toolPaths[0]);
    const sampleBtn = page.getByRole('button', { name: /sample|example|load|preset/i }).first();
    await expect(sampleBtn).toBeVisible();
    await sampleBtn.click();

    const runBtn = page.getByRole('button', { name: /run|validate|format|generate|build|match|calculate/i }).first();
    if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
      await runBtn.click();
    }

    const copyBtn = page.getByRole('button', { name: /copy/i }).first();
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();
    await expect(page.locator('[aria-live], [role="status"]').filter({ hasText: /copied|copy/i }).first()).toBeVisible();
    expect(await page.evaluate(() => (window.__labPairwiseCopied || '').length)).toBeGreaterThan(0);

    const catalogNavLink = page.locator('header a[href*="/freebies/catalog"]:visible, footer a[href*="/freebies/catalog"]:visible, main a[href*="/freebies/catalog"]:visible').first();
    if ((await catalogNavLink.count()) > 0) {
      await catalogNavLink.click();
    } else {
      await page.goto('/freebies/catalog/');
    }
    await expect(page).toHaveURL(/\/freebies\/catalog/);
    expect(await page.locator('main a[href*="/freebies/r/"]').count()).toBeGreaterThan(0);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(toolPaths[0].replace(/\/$/, '')));
    await assertSingleH1AndMainLandmark(page);

    await checkErrors();
  });
});
