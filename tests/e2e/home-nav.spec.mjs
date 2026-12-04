import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  MOBILE_VIEWPORTS,
  DESKTOP_VIEWPORTS,
  VIEWPORT_DIMENSIONS,
  discoverJourneyLinks,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

function extractUniqueResourcePaths(hrefs) {
  const seen = new Set();
  for (const href of hrefs) {
    if (!href) continue;
    try {
      const pathname = new URL(href, 'http://127.0.0.1').pathname;
      const match = pathname.match(/^(\/freebies\/r\/[^/]+)\/?$/);
      if (match) {
        seen.add(`${match[1]}/`);
      }
    } catch {
      // ignore invalid hrefs
    }
  }
  return Array.from(seen);
}

test.describe('Home & Navigation — Tier 1 (Happy Path)', () => {
  test('F1, F2, F7, F8: /freebies/ renders 5-section hierarchy, semantic hero, single H1, main#main, and compact header', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const res = await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);

    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    // Compact header with River brand, "Cyrus Alcala" byline (N1/F8), and core nav destinations
    const header = page.locator('header').first();
    await expect(header).toBeVisible();
    await expect(header).toContainText(/AI Freebies River|Freebies River/i);
    await expect(header).toContainText(/Cyrus Alcala/i);
    await expect(header.locator('a[href*="/freebies/"]')).not.toHaveCount(0);

    // Semantic hero: heading, short promise, single search box, and visual art element inside hero section
    const main = page.locator('main#main');
    const heroSection = main.locator('section').first();
    await expect(heroSection).toBeVisible();
    await expect(heroSection.locator('h1')).toHaveCount(1);

    const searchInput = heroSection.locator('input[type="search"], input[role="searchbox"], input[name="q"]');
    await expect(searchInput).toHaveCount(1);
    await expect(searchInput.first()).toBeVisible();

    const heroVisual = heroSection.locator('picture img, img, svg:not(button svg)').first();
    await expect(heroVisual, 'Hero section must render visual art').toBeVisible();

    const heroImg = heroSection.locator('img').first();
    if (await heroImg.count()) {
      await heroImg.evaluate(async (img) => {
        if (img.getAttribute('loading') !== 'lazy' && !img.complete) {
          await new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          });
        }
        if (img.getAttribute('loading') !== 'lazy' && (!img.complete || img.naturalWidth === 0)) {
          throw new Error(`Hero image failed to load: ${img.getAttribute('src')}`);
        }
        const hasDims = Boolean(img.getAttribute('width') && img.getAttribute('height'));
        const style = window.getComputedStyle(img);
        const hasAspect = Boolean(style.aspectRatio && style.aspectRatio !== 'auto');
        if (!hasDims && !hasAspect) {
          throw new Error(`Hero image missing explicit width/height attributes or aspect-ratio: ${img.getAttribute('src')}`);
        }
      });
    }

    // Five sections present in Serene Abundance hierarchy (Welcome, Journeys, Today's Flow, Featured, Explore)
    const sectionCount = await main.locator('section').count();
    expect(sectionCount, 'Homepage should structure its 5 hierarchy sections semantically').toBeGreaterThanOrEqual(5);

    checkErrors();
  });

  test('F3: Home preserves all five journeys and offers the eight reference shortcuts', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    const journeyLinks = await discoverJourneyLinks(page);
    expect(journeyLinks.sort()).toEqual([
      '/freebies/build/',
      '/freebies/connect/',
      '/freebies/create/',
      '/freebies/earn/',
      '/freebies/learn/',
    ]);

    const journeySection = page.getByRole('region', { name: 'Choose your journey', exact: true });
    await expect(journeySection).toBeVisible();

    const hrefs = await page.locator('section[aria-labelledby="river-journeys-heading"] a[href]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));

    expect(hrefs).toEqual([
      '/freebies/start/',
      '/freebies/catalog/?q=image',
      '/freebies/kits/ai-filmmaking-on-a-budget/',
      '/freebies/create/',
      '/freebies/kits/no-code-automation-starter/',
      '/freebies/build/',
      '/freebies/learn/',
      '/freebies/catalog/',
    ]);

    checkErrors();
  });

  test('F4, F5, F6: Today’s Flow (<=3 items or quiet state), Featured Journey, and Explore the River entry points', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    const main = page.locator('main#main');

    // §3 Today's Flow
    const todaysFlow = main.locator('section').filter({ hasText: /Today['’]?s Flow/i }).first();
    await expect(todaysFlow).toBeVisible();
    const rawFlowHrefs = await todaysFlow
      .locator('a[href*="/freebies/r/"]')
      .evaluateAll((els) => els.map((a) => a.getAttribute('href') || ''));
    const flowResourceLinks = extractUniqueResourcePaths(rawFlowHrefs).length;
    expect(flowResourceLinks, 'Today’s Flow must display at most 3 discoveries').toBeLessThanOrEqual(3);
    const flowText = await todaysFlow.innerText();
    const hasVisibleDate = /\b(?:\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2})\b/i.test(flowText);
    const hasQuietState = flowResourceLinks === 0 && /quiet|no new|nothing new|evergreen|calm|steady|all caught up/i.test(flowText);
    expect(
      (flowResourceLinks > 0 && hasVisibleDate) || hasQuietState,
      'Today’s Flow must display <=3 dated items or an explicit quiet/evergreen state message'
    ).toBe(true);
    await expect(todaysFlow.locator('a[href*="/freebies/latest/"]')).toBeVisible();

    // §4 Featured Journey
    const featuredSection = main.locator('section').filter({ hasText: /Featured/i }).first();
    await expect(featuredSection).toBeVisible();
    await expect(featuredSection.locator('a[href^="/freebies/"]').first()).toBeVisible();

    // §5 Explore the River -> Catalog, Collections, Latest, AI Lab (scoped strictly inside exploreSection)
    const exploreSection = main.locator('section').filter({ hasText: /Explore the River/i }).first();
    await expect(exploreSection).toBeVisible();
    await expect(exploreSection.locator('a[href*="/freebies/catalog/"]').first()).toBeVisible();
    await expect(exploreSection.locator('a[href*="/freebies/collections/"]').first()).toBeVisible();
    await expect(exploreSection.locator('a[href*="/freebies/latest/"]').first()).toBeVisible();
    await expect(exploreSection.locator('a[href*="/freebies/lab/"]').first()).toBeVisible();

    checkErrors();
  });

  test('F11: Start Here primary action navigates to /freebies/start/ with valid landmark and beginner guidance', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    const startLink = page.locator('main#main a[href*="/freebies/start/"]').first();
    await expect(startLink).toBeVisible();
    await startLink.click();
    await page.waitForURL(/\/freebies\/start\/?$/);

    await assertSingleH1AndMainLandmark(page);
    await expect(page.locator('main#main')).toContainText(/start|beginner|journey|step/i);

    checkErrors();
  });

  test('F14: Footer contains creator credit, VAFH link, methodology/about link, RSS feed, and secondary portfolio links', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    const footer = page.locator('footer').last();
    await expect(footer).toBeVisible();
    await expect(footer).toContainText(/Cyrus Alcala/i);
    await expect(footer.locator('a[href^="https://remotejobs-ph.pages.dev"]')).toBeVisible();
    await expect(footer.locator('a[href*="/freebies/about/"]')).toBeVisible();
    await expect(footer.locator('a[href*="/freebies/feed.xml"]')).toBeVisible();
    await expect(footer.locator('a[href="/work/"], a[href="/about/"]').first()).toBeVisible();

    checkErrors();
  });

  test('F19, F20, F21: Hero search navigates to /freebies/catalog/?q=... and visible images load cleanly with dimensions', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    // Wait for non-lazy visible images and assert naturalWidth > 0 plus explicit dimensions
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('main#main img'))
        .filter((img) => {
          const style = window.getComputedStyle(img);
          return style.display !== 'none' && img.getAttribute('loading') !== 'lazy';
        })
        .every((img) => img.complete)
    );

    const imageIssues = await page.locator('main#main img').evaluateAll((imgs) => {
      const issues = [];
      for (const img of imgs) {
        const style = window.getComputedStyle(img);
        if (style.display === 'none') continue;
        const isLazy = img.getAttribute('loading') === 'lazy';
        if (!isLazy && (!img.complete || img.naturalWidth === 0)) {
          issues.push(`broken:${img.getAttribute('src')}`);
        }
        const hasDims = Boolean(img.getAttribute('width') && img.getAttribute('height'));
        const hasAspect = Boolean(style.aspectRatio && style.aspectRatio !== 'auto');
        if (!hasDims && !hasAspect) {
          issues.push(`missing-dimensions:${img.getAttribute('src')}`);
        }
      }
      return issues;
    });
    expect(imageIssues, `Image issues on /freebies/: ${imageIssues.join(', ')}`).toEqual([]);

    // Submit hero search query
    const searchInput = page.locator('main#main input[type="search"], main#main input[role="searchbox"], main#main input[name="q"]').first();
    await searchInput.fill('video');
    await searchInput.press('Enter');
    await page.waitForURL(/\/freebies\/catalog\/.*q=video/i);
    await assertSingleH1AndMainLandmark(page);

    checkErrors();
  });
});

test.describe('Home & Navigation — Tier 2 (Boundary / Negative / Error / Mobile)', () => {
  test('F17: Living river animation respects prefers-reduced-motion and provides user-controlled pause toggle', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    // 1. Reduced motion emulation
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);

    const activeInfiniteAnimations = await page.evaluate(() => {
      const running = [];
      for (const el of document.querySelectorAll('body *')) {
        const style = window.getComputedStyle(el);
        if (
          style.animationName !== 'none' &&
          style.animationIterationCount === 'infinite' &&
          style.animationPlayState === 'running' &&
          parseFloat(style.animationDuration) > 0
        ) {
          running.push(el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : ''));
        }
      }
      return running;
    });
    expect(
      activeInfiniteAnimations,
      'Infinite CSS animations must be disabled/paused under prefers-reduced-motion: reduce'
    ).toEqual([]);
    await expect(page.getByRole('button', { name: 'River motion reduced by device' })).toBeDisabled();
    await expect(page.locator('.river-hero-water')).toHaveCSS('animation-name', 'none');

    // 2. User-controlled pause toggle under normal motion
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.river-hero-water')).toHaveCSS('animation-iteration-count', '1');
    const duration = await page.locator('.river-hero-water').evaluate((water) => parseFloat(getComputedStyle(water).animationDuration));
    expect(duration).toBeLessThan(5);
    await expect(page.locator('.river-hero button#river-motion-toggle')).toHaveCount(0);

    const pauseBtn = page.getByRole('button', { name: /pause|play|resume|motion|river/i }).first();
    await expect(pauseBtn, 'Living river must expose a user-controlled pause button').toBeVisible();
    const initialPressed = await pauseBtn.getAttribute('aria-pressed');
    const initialLabel = (await pauseBtn.getAttribute('aria-label')) || (await pauseBtn.innerText());
    await pauseBtn.click();
    const afterPressed = await pauseBtn.getAttribute('aria-pressed');
    const afterLabel = (await pauseBtn.getAttribute('aria-label')) || (await pauseBtn.innerText());
    expect(
      initialPressed !== afterPressed || initialLabel !== afterLabel || /resume|play|paused/i.test(afterLabel),
      'Clicking the river pause toggle must change aria-pressed or accessible button label state'
    ).toBe(true);

    checkErrors();
  });

  test('F8, F9: Mobile viewports (320, 360, 390, 430) have zero horizontal overflow, valid tap targets, and reachable Earn/Connect', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const width of MOBILE_VIEWPORTS) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[width]);
      await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });
      await assertNoHorizontalOverflow(page);
      await assertMinimumTapTargets(page, 'header a[href], header button, main a[href], main button', 24);
    }

    // Verify Earn and Connect are reachable on 390px mobile (either inline or via accessible menu button)
    await page.setViewportSize(VIEWPORT_DIMENSIONS[390]);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    const menuToggle = page.locator('header details summary, header button[aria-expanded], header button[aria-controls], header button:has-text("Menu")').first();
    if (await menuToggle.isVisible()) {
      await menuToggle.click();
    }
    await expect(page.locator('details a[href^="/freebies/earn/"]').first()).toBeVisible();
    await expect(page.locator('details a[href^="/freebies/connect/"]').first()).toBeVisible();

    checkErrors();
  });

  test('F10, F24: Desktop/tablet viewports (768, 1024, 1280, 1440) have zero overflow and no duplicate search boxes', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const width of DESKTOP_VIEWPORTS) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[width]);
      await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });
      await assertNoHorizontalOverflow(page);
      const searchCount = await page.locator('input[type="search"], input[role="searchbox"]').count();
      expect(searchCount, `Expected <= 1 search input at ${width}px, got ${searchCount}`).toBeLessThanOrEqual(1);
    }

    checkErrors();
  });

  test('F2, F20: Hero remains readable, searchable, and error-free when hero image/media requests fail', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, {
      ignore: [/Failed to load resource: net::ERR_FAILED/i],
    });
    await page.route(/\.(png|webp|avif|jpg|jpeg|svg)(\?.*)?$/i, (route) => route.abort());

    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });
    await assertSingleH1AndMainLandmark(page);
    await assertNoHorizontalOverflow(page);

    const searchInput = page.locator('main#main input[type="search"], main#main input[role="searchbox"], main#main input[name="q"]').first();
    await expect(searchInput).toBeVisible();
    await expect(page.locator('main a[href^="/freebies/learn/"]').first()).toBeVisible();

    checkErrors();
  });

  test('F7, N1: No career banner, Hire Me CTA, notification bell, or fake mockup slop on /freebies/', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    await assertNoForbiddenMockupArtifacts(page);
    const hireMeCount = await page.locator('main#main a, main#main button').filter({ hasText: /\bHire Me\b/i }).count();
    expect(hireMeCount, 'River landing page must not contain an aggressive Hire Me CTA').toBe(0);

    const bellCount = await page.locator('[aria-label*="notification" i]').count();
    expect(bellCount, 'Mockup notification bell must not be reproduced').toBe(0);

    checkErrors();
  });

  test('F1: Non-existent route under /freebies/ returns HTTP 404 cleanly without JS crashes', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, { expected404: ["/freebies/nonexistent-route-e2e-check/"] });
    const res = await page.goto(`${BASE_URL}/freebies/nonexistent-route-e2e-check/`, {
      waitUntil: 'domcontentloaded',
    });
    expect(res?.status()).toBe(404);
    await expect(page.locator('body')).toContainText(/404|not found|missing/i);
    checkErrors();
  });
});
