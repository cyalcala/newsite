import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  MOBILE_VIEWPORTS,
  VIEWPORT_DIMENSIONS,
  fetchCatalogIndex,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
} from './helpers/opaque.mjs';

const extractResources = (data) => (Array.isArray(data) ? data : (data?.resources || data?.items || []));

const readDownloadText = async (download) => {
  const stream = await download.createReadStream();
  if (!stream) return '';
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
};

const installClipboardSpy = async (page, context, varName = '__copiedText') => {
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
          // fall through to prototype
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

test.describe('Tier 1 — Local Bookmarks & Frictionless Sharing', () => {
  test('Save bookmarks in localStorage without account & persist across reload', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThanOrEqual(2);

    const chosen = resources.slice(0, 2);
    for (const item of chosen) {
      await page.goto(`/freebies/r/${item.slug}/`);
      const saveBtn = page.getByRole('button', { name: /save|bookmark/i }).first();
      await expect(saveBtn).toBeVisible();
      await saveBtn.click();
      await expect(page.getByText(/sign in|log in|create account/i)).toHaveCount(0);
    }

    await page.goto('/freebies/saved/');
    await assertSingleH1AndMainLandmark(page);
    for (const item of chosen) {
      await expect(page.locator('main').getByText(item.title, { exact: false }).first()).toBeVisible();
    }

    await page.reload();
    for (const item of chosen) {
      await expect(page.locator('main').getByText(item.title, { exact: false }).first()).toBeVisible();
    }

    const storageCount = await page.evaluate(() => localStorage.length);
    expect(storageCount).toBeGreaterThan(0);
    await checkErrors();
  });

  test('Export saved bookmarks as JSON & plain text with titles, slugs & URLs', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThanOrEqual(2);

    const chosen = resources.slice(0, 2);
    for (const item of chosen) {
      await page.goto(`/freebies/r/${item.slug}/`);
      await page.getByRole('button', { name: /save|bookmark/i }).first().click();
    }

    await page.goto('/freebies/saved/');

    const jsonBtn = page.getByRole('button', { name: /export.*json|download.*json|json/i }).first();
    await expect(jsonBtn).toBeVisible();
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      jsonBtn.click(),
    ]);
    const jsonRaw = await readDownloadText(jsonDownload);
    const parsed = JSON.parse(jsonRaw);
    const serialized = JSON.stringify(parsed);
    expect(serialized).toContain(chosen[0].title);
    expect(serialized).toContain(chosen[0].slug);
    expect(serialized).toContain(chosen[1].title);
    expect(serialized).toContain(chosen[1].slug);

    const textBtn = page.getByRole('button', { name: /export.*(text|txt|markdown|md)|plain text|text/i }).first();
    await expect(textBtn).toBeVisible();
    const [textDownload] = await Promise.all([
      page.waitForEvent('download'),
      textBtn.click(),
    ]);
    const textRaw = await readDownloadText(textDownload);
    expect(textRaw).toContain(chosen[0].title);
    expect(textRaw).toContain(chosen[0].slug);
    expect(textRaw).toContain(chosen[1].title);
    expect(textRaw).toContain(chosen[1].slug);
    expect(textRaw).toMatch(/https?:\/\/[^\s]+\/freebies\/r\/|\/freebies\/r\//);

    await checkErrors();
  });

  test('Clear / Reset bookmarks restores clean empty state', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThanOrEqual(2);

    for (const item of resources.slice(0, 2)) {
      await page.goto(`/freebies/r/${item.slug}/`);
      await page.getByRole('button', { name: /save|bookmark/i }).first().click();
    }

    await page.goto('/freebies/saved/');
    const clearBtn = page.getByRole('button', { name: /clear|reset|remove all/i }).first();
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();

    const confirmBtn = page.getByRole('button', { name: /confirm|yes, clear/i }).first();
    if ((await confirmBtn.count()) > 0 && (await confirmBtn.isVisible())) {
      await confirmBtn.click();
    }

    await expect(page.locator('main a[href*="/freebies/catalog"]').first()).toBeVisible();
    await expect(page.locator('main').getByText(/no saved|empty|nothing saved/i).first()).toBeVisible();

    await page.reload();
    await expect(page.locator('main').getByText(/no saved|empty|nothing saved/i).first()).toBeVisible();

    await checkErrors();
  });

  test('Share / Copy link in <=2 interactions + aria-live confirmation on resource, kit & track', async ({ page, request, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__copiedText');

    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    await page.goto('/freebies/collections/');
    const kitHref = await page.locator('main a[href*="/freebies/kits/"]').first().getAttribute('href');
    const trackHref = await page.locator('main a[href*="/freebies/tracks/"]').first().getAttribute('href');
    expect(kitHref).toBeTruthy();
    expect(trackHref).toBeTruthy();

    const shareTargets = [
      `/freebies/r/${resources[0].slug}/`,
      kitHref,
      trackHref,
    ];

    for (const target of shareTargets) {
      await page.goto(target);
      await page.evaluate(() => { window.__copiedText = null; });
      const shareBtn = page.getByRole('button', { name: /share|copy link/i }).first();
      await expect(shareBtn).toBeVisible();
      await shareBtn.click();

      const copyOption = page.getByRole('button', { name: /copy link|copy url/i }).first();
      if ((await copyOption.count()) > 0 && (await copyOption.isVisible())) {
        await copyOption.click();
      }

      const live = page.locator('[aria-live], [role="status"]').filter({ hasText: /copied|link/i }).first();
      await expect(live).toBeVisible();

      const copied = await page.evaluate(() => window.__copiedText);
      expect(copied).toContain(target);
    }

    await checkErrors();
  });

  test('Recipient cold arrival without account wall', async ({ page, request, browser }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    await page.goto('/freebies/collections/');
    const kitHref = await page.locator('main a[href*="/freebies/kits/"]').first().getAttribute('href');
    expect(kitHref).toBeTruthy();

    const urls = [
      `/freebies/r/${resources[0].slug}/`,
      kitHref,
      '/freebies/catalog/?q=video',
    ];

    for (const url of urls) {
      const recipientCtx = await browser.newContext({ baseURL: BASE_URL });
      const recipientPage = await recipientCtx.newPage();
      try {
        const res = await recipientPage.goto(url);
        expect(res?.status()).toBe(200);
        await assertSingleH1AndMainLandmark(recipientPage);
        await expect(recipientPage.getByText(/sign in to view|login required|create an account/i)).toHaveCount(0);
        const primaryAction = recipientPage.locator('main a[href^="https://"], main a[href*="/freebies/r/"]').first();
        await expect(primaryAction).toBeVisible();
      } finally {
        await recipientCtx.close();
      }
    }

    await checkErrors();
  });

  test('Native navigator.share path on resource & kit pages', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    await page.addInitScript(() => {
      window.__nativeSharePayload = null;
      try {
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: async (payload) => {
            window.__nativeSharePayload = payload;
          },
        });
      } catch {
        // ignore
      }
    });

    await page.goto('/freebies/collections/');
    const kitHref = await page.locator('main a[href*="/freebies/kits/"]').first().getAttribute('href');
    expect(kitHref).toBeTruthy();

    for (const target of [`/freebies/r/${resources[0].slug}/`, kitHref]) {
      await page.goto(target);
      await page.evaluate(() => {
        window.__nativeSharePayload = null;
      });
      const shareBtn = page.getByRole('button', { name: /share/i }).first();
      await expect(shareBtn).toBeVisible();
      await shareBtn.click();

      const payload = await page.evaluate(() => window.__nativeSharePayload);
      expect(payload).toBeTruthy();
      expect(payload.url || payload.text).toContain(target);

      const live = page.locator('[aria-live], [role="status"]').filter({ hasText: /shared|copied/i }).first();
      await expect(live).toBeVisible();
    }

    await checkErrors();
  });
});

test.describe('Tier 2 — Bookmarks & Share Resilience, Edge Cases & A11y', () => {
  test('Empty /freebies/saved/ state explains local-only storage', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/saved/');
    await assertSingleH1AndMainLandmark(page);

    const mainText = await page.locator('main').innerText();
    expect(mainText).toMatch(/local|browser|no account|saved on this device/i);
    await expect(page.locator('main a[href*="/freebies/catalog"]').first()).toBeVisible();

    await checkErrors();
  });

  test('XSS & corrupt real localStorage key resilience', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    let dialogFired = false;
    page.on('dialog', () => {
      dialogFired = true;
    });

    // Save one genuine item first to discover the app's real storage key via opaque inspection
    await page.goto(`/freebies/r/${resources[0].slug}/`);
    const beforeStorage = await page.evaluate(() => ({ ...localStorage }));
    await page.getByRole('button', { name: /save|bookmark/i }).first().click();

    const realKey = await page.evaluate(
      ({ before, slug, stableId }) => {
        const keys = Object.keys(localStorage);
        const changedKeys = keys.filter(
          (k) => !Object.prototype.hasOwnProperty.call(before, k) || localStorage.getItem(k) !== before[k]
        );
        const containsItem = (k) => {
          const val = localStorage.getItem(k) || '';
          return Boolean((slug && val.includes(slug)) || (stableId && val.includes(stableId)));
        };
        return changedKeys.find(containsItem) || keys.find(containsItem) || changedKeys[0] || null;
      },
      { before: beforeStorage, slug: resources[0].slug, stableId: resources[0].stable_id || '' }
    );
    expect(realKey).toBeTruthy();

    // Inject XSS payload into the real storage key while preserving shape
    await page.evaluate((key) => {
      const existing = localStorage.getItem(key);
      let parsed = null;
      try { parsed = JSON.parse(existing || 'null'); } catch { parsed = null; }
      const xssItem = {
        stable_id: 'unknown-id-999',
        slug: 'nonexistent-slug-999',
        title: '<img src=x onerror="window.__xss=1">',
      };
      if (Array.isArray(parsed)) {
        localStorage.setItem(key, JSON.stringify([xssItem]));
      } else if (parsed && typeof parsed === 'object') {
        const listKey = ['items', 'resources', 'bookmarks'].find((k) => Array.isArray(parsed[k]));
        if (listKey) {
          parsed[listKey] = [xssItem];
          localStorage.setItem(key, JSON.stringify(parsed));
        } else {
          localStorage.setItem(key, JSON.stringify([xssItem]));
        }
      } else {
        localStorage.setItem(key, JSON.stringify([xssItem]));
      }
    }, realKey);

    await page.goto('/freebies/saved/');
    expect(dialogFired).toBe(false);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('main script, main img[onerror], main svg[onload]')).toHaveCount(0);
    await assertSingleH1AndMainLandmark(page);

    // Now overwrite that EXACT real storage key with corrupt JSON and reload
    await page.evaluate((key) => {
      localStorage.setItem(key, '{bad-json');
    }, realKey);

    await page.reload();
    await assertSingleH1AndMainLandmark(page);
    await expect(page.locator('main a[href*="/freebies/catalog"]').first()).toBeVisible();

    await checkErrors();
  });

  test('Clipboard write failure & navigator.share AbortError fallback', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    // Case 1: clipboard rejected, no navigator.share
    await page.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      } catch {
        // ignore
      }
      const denyWrite = async () => {
        throw new DOMException('Denied', 'NotAllowedError');
      };
      try {
        if (navigator.clipboard) {
          try {
            Object.defineProperty(navigator.clipboard, 'writeText', {
              configurable: true,
              value: denyWrite,
            });
            return;
          } catch {
            // fallback to prototype
          }
        }
        if (typeof Clipboard !== 'undefined' && Clipboard.prototype) {
          Object.defineProperty(Clipboard.prototype, 'writeText', {
            configurable: true,
            value: denyWrite,
          });
        } else {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: denyWrite },
          });
        }
      } catch {
        try {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: denyWrite },
          });
        } catch {
          // ignore
        }
      }
    });

    await page.goto(`/freebies/r/${resources[0].slug}/`);
    await page.getByRole('button', { name: /share|copy link/i }).first().click();
    const copyOption = page.getByRole('button', { name: /copy link|copy url/i }).first();
    if ((await copyOption.count()) > 0 && (await copyOption.isVisible())) {
      await copyOption.click();
    }

    const fallbackStatus = page.locator('[aria-live], [role="status"], [data-share-fallback]')
      .filter({ hasText: /copy|select|url|https?:\/\/|manual/i })
      .first();
    const readonlyFallback = page.locator('input[readonly]').first();
    await expect(fallbackStatus.or(readonlyFallback).first()).toBeVisible();
    if ((await readonlyFallback.count()) > 0 && (await readonlyFallback.isVisible())) {
      expect(await readonlyFallback.inputValue()).toMatch(/https?:\/\/|\/freebies\/r\//);
    }

    // Case 2: navigator.share throws AbortError — must fail gracefully with no errors & usable Share button
    await page.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: async () => {
            throw new DOMException('User cancelled', 'AbortError');
          },
        });
      } catch {
        // ignore
      }
    });

    await page.goto(`/freebies/r/${resources[0].slug}/`);
    const shareBtn = page.getByRole('button', { name: /share/i }).first();
    await shareBtn.click();
    await page.waitForTimeout(150);
    await expect(shareBtn).toBeVisible();
    await expect(shareBtn).toBeEnabled();

    await checkErrors();
  });

  test('Bookmark toggle idempotency (save -> unsave -> save)', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    const item = resources[0];
    await page.goto(`/freebies/r/${item.slug}/`);
    const toggleBtn = page.getByRole('button', { name: /save|bookmark|saved/i }).first();

    await toggleBtn.click(); // save
    await toggleBtn.click(); // unsave
    await toggleBtn.click(); // save again

    await page.goto('/freebies/saved/');
    const matches = page.locator('main').getByText(item.title, { exact: false });
    expect(await matches.count()).toBe(1);

    await page.goto(`/freebies/r/${item.slug}/`);
    await page.getByRole('button', { name: /save|bookmark|saved/i }).first().click(); // unsave
    await page.goto('/freebies/saved/');
    await expect(page.locator('main').getByText(item.title, { exact: false })).toHaveCount(0);

    await checkErrors();
  });

  test('Mobile (320, 360, 390, 430) + keyboard-only + Axe scan on resource & /freebies/saved/', async ({ page, request, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__kbCopied');

    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    const resourceRoute = `/freebies/r/${resources[0].slug}/`;
    await page.goto(resourceRoute);

    const saveBtn = page.getByRole('button', { name: /save|bookmark/i }).first();
    const pressedBefore = await saveBtn.getAttribute('aria-pressed');
    await saveBtn.focus();
    await page.keyboard.press('Enter');
    const pressedAfter = await saveBtn.getAttribute('aria-pressed');
    if (pressedBefore !== null || pressedAfter !== null) {
      expect(pressedAfter).not.toBe(pressedBefore);
    } else {
      await expect(page.locator('[aria-live], [role="status"]').filter({ hasText: /saved|bookmark/i }).first()).toBeVisible();
    }

    const shareBtn = page.getByRole('button', { name: /share|copy link/i }).first();
    await shareBtn.focus();
    await page.keyboard.press('Enter');
    const copyOption = page.getByRole('button', { name: /copy link|copy url/i }).first();
    if ((await copyOption.count()) > 0 && (await copyOption.isVisible())) {
      await copyOption.focus();
      await page.keyboard.press('Enter');
    }
    await expect.poll(() => page.evaluate(() => window.__kbCopied)).toContain('/freebies/');
    await expect(page.locator('[aria-live], [role="status"]').filter({ hasText: /copied|shared|link/i }).first()).toBeVisible();

    await page.goto('/freebies/saved/');
    await expect(page.locator('main').getByText(resources[0].title, { exact: false }).first()).toBeVisible();

    for (const width of MOBILE_VIEWPORTS) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[width]);
      for (const route of [resourceRoute, '/freebies/saved/']) {
        await page.goto(route);
        await assertNoHorizontalOverflow(page);
        await assertMinimumTapTargets(
          page,
          'header.river-header a, header.river-header button, main#main a, main#main button',
          24
        );
      }
    }

    await page.setViewportSize(VIEWPORT_DIMENSIONS[1280]);
    for (const route of [resourceRoute, '/freebies/saved/']) {
      await page.goto(route);
      await runAxeScan(page, { tags: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
    }

    await checkErrors();
  });
});
