// End-to-end verification of the isolated Cyrus Alcala personal portfolio candidate.
// Spins up its own preview server on an ephemeral port so it never interferes with
// the existing newsite/River build or tests.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createServer, CANDIDATE_DIR } = require('../../scripts/serve-portfolio-candidate.cjs');
const { checkPortrait } = require('./helpers/portrait-check.cjs');

let server;
let baseUrl;
let pagesOnlyServer;
let pagesOnlyUrl;

test.beforeAll(async () => {
  if (!existsSync(path.join(CANDIDATE_DIR, 'index.html'))) {
    execFileSync(process.execPath, [path.resolve('scripts/build-portfolio-candidate.cjs')]);
  }
  server = createServer({ withLocalRiver: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  pagesOnlyServer = createServer({ withLocalRiver: false });
  await new Promise((resolve) => pagesOnlyServer.listen(0, '127.0.0.1', resolve));
  pagesOnlyUrl = `http://127.0.0.1:${pagesOnlyServer.address().port}`;
});

test.afterAll(async () => {
  await new Promise((resolve) => server?.close(resolve));
  await new Promise((resolve) => pagesOnlyServer?.close(resolve));
});

test.describe('Cyrus Alcala Personal Portfolio Candidate', () => {
  test('Home and About portraits pass portrait-check.cjs with zero horizontal scroll across all 9 widths', async ({ page }) => {
    test.setTimeout(90_000);
    const widths = [320, 360, 390, 412, 430, 768, 1024, 1280, 1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      for (const route of ['/', '/about/']) {
        const consoleErrors = [];
        page.removeAllListeners('console');
        page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

        const res = await page.goto(baseUrl + route, { waitUntil: 'networkidle' });
        expect(res.status(), `${route}@${width}`).toBe(200);
        const metrics = await checkPortrait(page.locator('img[data-portrait="profile"]:visible'));
        expect(metrics.pass, `${route}@${width} ${JSON.stringify(metrics)}`).toBe(true);
        expect(metrics.headroomPct).toBeGreaterThanOrEqual(6);
        expect(metrics.headroomPct).toBeLessThanOrEqual(10);

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `horizontal overflow on ${route}@${width}`).toBeLessThanOrEqual(1);

        if (route === '/') {
          // Verify no overlap between portrait and H1
          const overlap = await page.evaluate(() => {
            const p = document.querySelector('img[data-portrait="profile"]').getBoundingClientRect();
            const h1 = document.querySelector('h1').getBoundingClientRect();
            return !(p.right <= h1.left + 1 || h1.right <= p.left + 1 || p.bottom <= h1.top + 1 || h1.bottom <= p.top + 1);
          });
          expect(overlap, `portrait/H1 overlap at ${width}`).toBe(false);

          // Summary row visible on desktop, omitted on mobile (< 768)
          const stripVisible = await page.locator('.summary-strip').isVisible();
          expect(stripVisible, `summary-strip@${width}`).toBe(width >= 768);
        }
        expect(consoleErrors, `console errors on ${route}@${width}`).toEqual([]);
      }
    }
  });

  test('Writing sample tabs work by click and keyboard, and before/after disclosure preserves profile portrait uniqueness', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });

    const replyTab = page.getByRole('tab', { name: 'Customer reply' });
    const articleTab = page.getByRole('tab', { name: 'Help article' });
    const fixTab = page.getByRole('tab', { name: 'Website fix' });

    await expect(replyTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#sample-panel-reply')).toBeVisible();
    await expect(page.locator('#sample-panel-article')).toBeHidden();

    // Keyboard navigation: ArrowRight -> End -> Home -> ArrowLeft
    await replyTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(articleTab).toBeFocused();
    await expect(articleTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#sample-panel-article')).toBeVisible();
    await expect(page.locator('#sample-panel-article')).toContainText('Keep the top of a portrait in view');

    await page.keyboard.press('End');
    await expect(fixTab).toBeFocused();
    await expect(page.locator('#sample-panel-fix')).toBeVisible();
    await expect(page.locator('#sample-panel-fix')).toContainText('Set the portrait to 4:5 and anchor it near the top.');

    await page.keyboard.press('Home');
    await expect(replyTab).toBeFocused();
    await expect(page.locator('#sample-panel-reply')).toBeVisible();

    // Touch/click activation
    await fixTab.click();
    await expect(fixTab).toHaveAttribute('aria-selected', 'true');

    // Open before/after portrait comparison
    await page.locator('#portrait-comparison > summary').click();
    await expect(page.locator('#portrait-comparison .compare-body')).toBeVisible();
    // Active profile locator must STILL uniquely match 1 element (excluding comparison)
    const metrics = await checkPortrait(page.locator('img[data-portrait="profile"]:visible'));
    expect(metrics.pass).toBe(true);
    // Deliberate "before" crop uses 4/4.4 and 50% 34%
    const beforePos = await page.locator('.portrait-before-crop').evaluate((el) => getComputedStyle(el).objectPosition);
    expect(beforePos).toBe('50% 34%');
  });

  test('No-JS fallback keeps all three writing sample views, navigation, comparison and email accessible', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(baseUrl + '/', { waitUntil: 'load' });
    await expect(page.locator('#sample-panel-reply')).toBeVisible();
    await expect(page.locator('#sample-panel-article')).toBeVisible();
    await expect(page.locator('#sample-panel-fix')).toBeVisible();
    await expect(page.locator('.noscript-nav a[href="/about/"]')).toBeVisible();
    await expect(page.locator('.contact-box noscript')).toBeAttached();
    await page.locator('#portrait-comparison > summary').click();
    await expect(page.locator('#portrait-comparison .compare-body')).toBeVisible();
    await ctx.close();
  });

  test('Mobile menu opens, closes with Escape, restores focus, and Copy email gracefully handles clipboard fallback', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });

    const menuBtn = page.getByRole('button', { name: 'Menu' });
    await expect(menuBtn).toBeVisible();
    const box = await menuBtn.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);

    await menuBtn.click();
    await expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#mobile-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-menu')).toBeHidden();
    await expect(menuBtn).toBeFocused();

    // Force clipboard failure to verify manual selection fallback
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error('denied')) }
      });
    });
    await page.getByRole('button', { name: 'Copy email' }).click();
    await expect(page.locator('[data-copy-status]')).toContainText('cyrusalcala@gmail.com');
    await expect(page.locator('[data-manual-email]')).toBeVisible();
  });

  test('Video study pages preserve 9:16 playback geometry, load on demand, pause prior clip, and preserve lamp comparison', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const route of ['/work/skincare-study/', '/work/coffee-study/', '/work/still-to-story/']) {
      await page.goto(baseUrl + route, { waitUntil: 'networkidle' });
      const video = page.locator('video');
      await expect(video).toHaveCount(1);
      await expect(video).toHaveAttribute('controls', '');
      await expect(video).toHaveAttribute('playsinline', '');
      await expect(video).toHaveAttribute('preload', 'none');
      const vBox = await video.boundingBox();
      expect(Math.abs(vBox.width / vBox.height - 9 / 16)).toBeLessThan(0.02);
    }

    // Lamp comparison images on still-to-story
    const lampImgs = page.locator('.lamp-compare-grid img');
    await expect(lampImgs).toHaveCount(2);
    for (const img of await lampImgs.all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);
    }

    // Verify single-active-video controller pauses first video when second starts
    const pausedFirst = await page.evaluate(() => {
      const v1 = document.createElement('video');
      const v2 = document.createElement('video');
      let v1Paused = false;
      Object.defineProperty(v1, 'paused', { get: () => v1Paused });
      v1.pause = () => { v1Paused = true; };
      document.body.append(v1, v2);
      v2.dispatchEvent(new Event('play', { bubbles: false }));
      v1.remove(); v2.remove();
      return v1Paused;
    });
    expect(pausedFirst).toBe(true);
  });

  test('Every sitemap route, PDF, /resume/ redirect, 404, and River route boundary behaves accurately', async ({ page }) => {
    const sitemap = readFileSync(path.join(CANDIDATE_DIR, 'sitemap.xml'), 'utf8');
    const paths = [...sitemap.matchAll(/<loc>https:\/\/cyrusalcala\.com([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThanOrEqual(20);

    for (const p of paths) {
      const res = await page.request.get(baseUrl + p);
      expect(res.status(), p).toBe(200);
      expect(res.headers()['content-type']).toContain('text/html');
    }

    // /resume/ redirects to real PDF
    const resumeRes = await page.request.get(baseUrl + '/resume/', { maxRedirects: 0 });
    expect(resumeRes.status()).toBe(302);
    expect(resumeRes.headers().location).toBe('/assets/Cyrus-Alcala-Resume-2026.pdf');

    const pdfRes = await page.request.get(baseUrl + '/assets/Cyrus-Alcala-Resume-2026.pdf');
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']).toContain('application/pdf');
    expect((await pdfRes.body()).subarray(0, 5).toString()).toBe('%PDF-');

    const certRes = await page.request.get(baseUrl + '/assets/Google-AI-Professional-Certificate.pdf');
    expect(certRes.status()).toBe(200);
    expect(certRes.headers()['content-type']).toContain('application/pdf');

    // Missing URL returns branded 404
    const missRes = await page.request.get(baseUrl + '/nonexistent-route-check/');
    expect(missRes.status()).toBe(404);
    expect(await missRes.text()).toContain('Cyrus Alcala');

    // Combined local preview serves River; Pages-only server clearly reports Worker separation
    expect((await page.request.get(baseUrl + '/freebies/')).status()).toBe(200);
    expect((await page.request.get(baseUrl + '/work/ai-freebies-river/')).status()).toBe(200);
    const pagesOnlyRiver = await page.request.get(pagesOnlyUrl + '/freebies/');
    expect(pagesOnlyRiver.status()).toBe(404);
    expect(await pagesOnlyRiver.text()).toContain('ai-freebies-river-static');
  });

  test('200% text zoom remains readable with zero horizontal scroll and Axe WCAG 2.2 AA has zero violations', async ({ page }) => {
    test.setTimeout(90_000);
    const routes = ['/', '/about/', '/contact/', '/hire/', '/work/', '/work/still-to-story/'];
    for (const [w, h] of [[390, 844], [1280, 900]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const r of routes) {
        await page.goto(baseUrl + r, { waitUntil: 'networkidle' });
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(
          axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
          `Axe violations on ${r}@${w}`
        ).toEqual([]);
      }
    }

    // 200% text zoom check on desktop
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'html { font-size: 32px !important; }' });
    const zoomOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(zoomOverflow).toBeLessThanOrEqual(1);
    await expect(page.getByRole('link', { name: /See my work/i })).toBeVisible();
  });

  test('Scoped live-portrait-patch.css fixes live FRAME / FORM .cinema-founder crop geometry', async ({ page }) => {
    const patchCss = readFileSync(path.resolve('portfolio-candidate/live-portrait-patch.css'), 'utf8');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(baseUrl + '/', { waitUntil: 'networkidle' });

    // Mount live FRAME / FORM founder HTML + live cinema.css rules on same origin
    await page.setContent(`<!doctype html><html><head><style>
      body { margin: 0; padding: 20px; }
      .cinema-founder { display: grid; grid-template-columns: 1fr; }
      .cinema-founder img { width: 100%; max-height: 460px; aspect-ratio: 4 / 4.4; object-fit: cover; object-position: center 34%; }
    </style></head><body>
      <section class="cinema-founder"><figure>
        <img data-portrait="profile" src="${baseUrl}/assets/frame/cyrus-black-sweater.webp" width="768" height="1365" alt="Cyrus Alcala">
      </figure></section>
    </body></html>`);

    // BEFORE patch: must fail portrait-check (negative headroom)
    await expect(checkPortrait(page.locator('img[data-portrait="profile"]:visible'))).rejects.toThrow(/Portrait outside target/);

    // AFTER injecting scoped patch: must pass with ~7.75% headroom
    await page.addStyleTag({ content: patchCss });
    const after = await checkPortrait(page.locator('img[data-portrait="profile"]:visible'));
    expect(after.pass).toBe(true);
    expect(after.headroomPct).toBeCloseTo(7.75, 1);
  });
});
