import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  assertNoHorizontalOverflow,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

test.describe('River v19 — Returning Freelancer, Dossiers, Paths, Compare-3 & Resilience', () => {
  test('Signature Returning-Freelancer Journey (360px mobile: Descript alert -> Signal -> Compass -> Subtitle Edit dossier)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.setViewportSize({ width: 360, height: 800 });

    await page.addInitScript(() => {
      if (!sessionStorage.getItem('seeded_v15_e2e')) {
        sessionStorage.setItem('seeded_v15_e2e', '1');
        localStorage.setItem('river_last_seen_v1', JSON.stringify({ catalog_version: 15, seen_at: '2026-11-29T09:35:25Z' }));
        localStorage.setItem('river_saved_resources_v1', JSON.stringify([
          { id: 'curated:descript', slug: 'descript', title: 'Descript', saved_at: '2026-11-29T10:00:00Z' }
        ]));
      }
    });

    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(page);
    const slot = page.locator('[data-river-returning-slot]');
    await expect(slot).toContainText(/v15\s*→\s*v19/i);
    await expect(slot).toContainText(/Descript/i);

    // Reloading without acknowledgement MUST preserve the returning cursor
    await page.reload({ waitUntil: 'networkidle' });
    await expect(slot).toContainText(/v15\s*→\s*v19/i);

    // Follow alert to Signal #saved-impact
    await page.goto(`${BASE_URL}/freebies/signal/#saved-impact`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(page);
    await expect(page.locator('#saved-impact')).toContainText(/Descript/i);
    await expect(page.locator('#saved-impact')).toContainText(/60 media minutes|720p|watermark/i);

    // Query Compass for commercial watermark-free subtitles
    await page.goto(`${BASE_URL}/freebies/compass/?q=subtitles+no+watermark+commercial`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(page);
    const list = page.locator('#rt-compass-list');
    await expect(list).toContainText(/Subtitle Edit|whisper\.cpp|Kdenlive/i);
    await expect(list).not.toContainText(/\bDescript\b/i);

    // Open Subtitle Edit decision guide
    await page.goto(`${BASE_URL}/freebies/r/subtitle-edit/`, { waitUntil: 'networkidle' });
    await assertNoHorizontalOverflow(page);
    await expect(page.locator('#river-dossier-heading')).toBeVisible();
    await expect(page.locator('.river-offer-table')).toBeVisible();

    // Confirm saved bookmark survived intact
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('river_saved_resources_v1') || '[]'));
    expect(saved.some((b) => b.slug === 'descript')).toBe(true);

    // Explicit acknowledgement clears the returning banner on home
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Mark changes seen' }).click();
    await expect(slot).toBeEmpty();
    await page.reload({ waitUntil: 'networkidle' });
    await expect(slot).toBeEmpty();

    checkErrors();
  });

  test('Compass Taglish abstention obstacle box and Compare-up-to-3 table', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });

    // Unanswerable paying-client Filipino voiceover no card -> must abstain cleanly
    await page.goto(`${BASE_URL}/freebies/compass/?q=voiceover+for+paying+client+filipino+language+no+card`, { waitUntil: 'networkidle' });
    await expect(page.locator('#rt-compass-abstention')).toBeVisible();
    await expect(page.locator('#rt-compass-list li')).toHaveCount(0);

    // Answerable query + compare 2 options
    await page.goto(`${BASE_URL}/freebies/compass/?q=free+video+editor+1080p+no+watermark`, { waitUntil: 'networkidle' });
    const compareBtns = page.locator('#rt-compass-list input[data-compare-slug]');
    expect(await compareBtns.count()).toBeGreaterThanOrEqual(2);
    await compareBtns.nth(0).check();
    await compareBtns.nth(1).check();
    await expect(page.locator('#rt-compass-compare')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    checkErrors();
  });

  test('New /freebies/guides/, /freebies/paths/, and /freebies/about/?item= correction prefill pass mobile layout & WCAG 2.2 AA', async ({ page }) => {
    test.setTimeout(90_000);
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const width of [320, 360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/freebies/guides/', '/freebies/paths/']) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
        await assertSingleH1AndMainLandmark(page);
        await assertNoHorizontalOverflow(page);
        await assertNoForbiddenMockupArtifacts(page);
      }
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    for (const route of ['/freebies/guides/', '/freebies/paths/', '/freebies/r/subtitle-edit/', '/freebies/about/?item=descript&reason=paywall#corrections']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
      await runAxeScan(page, { tags: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
    }

    await expect(page.locator('#corr-item')).toHaveValue('descript');
    await expect(page.locator('#corr-reason')).toHaveValue('paywall');
    checkErrors();
  });

  test('Storage-disabled resilience: core browsing and links stay error-free when localStorage throws', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE_URL });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('QuotaExceededError / Storage disabled', 'SecurityError'); }
      });
    });
    const checkErrors = assertNoConsoleOrPageErrors(page);
    for (const route of ['/freebies/', '/freebies/guides/', '/freebies/paths/', '/freebies/r/subtitle-edit/', '/freebies/compass/']) {
      const res = await page.goto(route, { waitUntil: 'networkidle' });
      expect(res?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(page);
    }
    checkErrors();
    await ctx.close();
  });

  test('No-JS core browsing works cleanly across Home, Guides, Paths, Latest, and Dossier pages', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE_URL, javaScriptEnabled: false });
    const page = await ctx.newPage();
    for (const route of ['/freebies/', '/freebies/guides/', '/freebies/paths/', '/freebies/latest/', '/freebies/r/subtitle-edit/']) {
      const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(page);
      expect(await page.locator('main a[href]').count()).toBeGreaterThan(2);
    }
    await ctx.close();
  });
});
