import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

test.describe('Tier 1 — Creator Identity, Case Study & Portfolio Regression (N1–N6, Q17)', () => {
  test('N1 Creator byline & zero homepage career clutter (/freebies/)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/');

    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    const headerText = (await page.locator('header').textContent()) || '';
    const footerText = (await page.locator('footer').textContent()) || '';
    expect(`${headerText} ${footerText}`).toMatch(/Cyrus Alcala/i);

    const mainText = await page.locator('main').innerText();
    const pageTitle = await page.title();
    const metaDesc = (await page.locator('meta[name="description"]').getAttribute('content')) || '';

    const clutterRe = /\bhire me\b|open to work|recruiting dashboard|years of experience/i;
    expect(headerText).not.toMatch(clutterRe);
    expect(mainText).not.toMatch(clutterRe);
    expect(footerText).not.toMatch(clutterRe);
    expect(pageTitle).not.toMatch(clutterRe);
    expect(metaDesc).not.toMatch(clutterRe);

    await expect(page.locator('main a, main button').filter({ hasText: /hire me/i })).toHaveCount(0);
    await expect(page.getByText(/sign up to continue|create an account to browse/i)).toHaveCount(0);

    await checkErrors();
  });

  test('N6 Methodology, verification levels, corrections/takedown & privacy (/freebies/about/)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/');

    const aboutLink = page.locator('a[href*="/freebies/about"]:visible').first();
    await expect(aboutLink).toBeVisible();
    await aboutLink.click();
    await expect(page).toHaveURL(/\/freebies\/about\/?/);

    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    const bodyText = await page.locator('main').innerText();
    expect(bodyText).toMatch(/methodology/i);
    expect(bodyText).toMatch(/discovered/i);
    expect(bodyText).toMatch(/source[-_ ]verified/i);
    expect(bodyText).toMatch(/editorially[-_ ]curated/i);
    expect(bodyText).toMatch(/hands[-_ ]on[-_ ]tested/i);
    expect(bodyText).toMatch(/correction|takedown|withdraw/i);
    expect(bodyText).toMatch(/privacy|no tracking|localStorage/i);

    const caseStudyLink = page.locator('main a[href*="/work/ai-freebies-river"]').first();
    await expect(caseStudyLink).toBeVisible();

    await checkErrors();
  });

  test('N2/N3/N4 Case study /work/ai-freebies-river/ & Work/footer discovery', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    await page.goto('/work/');
    const workCaseLink = page.locator('main a[href*="/work/ai-freebies-river"]').first();
    await expect(workCaseLink).toBeVisible();
    await workCaseLink.click();
    await expect(page).toHaveURL(/\/work\/ai-freebies-river\/?/);

    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    const h1Text = ((await page.locator('h1').first().innerText()) || '').replace(/\s+/g, ' ').trim();
    expect(h1Text.length).toBeGreaterThan(8);
    expect(h1Text).not.toMatch(/\b(?:forward deployed engineer|knowledge manager|process improvement manager|hire me)\b/i);

    await page.locator('main summary').filter({ hasText: 'Engineering, knowledge and process evidence' }).click();
    const text = await page.locator('main').innerText();
    expect(text).toMatch(/problem|audience/i);
    expect(text).toMatch(/constraint/i);
    expect(text).toMatch(/architecture|lake|refinery|snapshot|pipeline/i);
    expect(text).toMatch(/process/i);
    expect(text).toMatch(/owner|self[- ]directed/i);
    expect(text).toMatch(/agent[- ]assisted/i);
    expect(text).toMatch(/tradeoff|limitation|unknown/i);

    // N4 Separate role-to-evidence coverage with honest "not demonstrated" label
    expect(text).toMatch(/forward deployed|\bfde\b/i);
    expect(text).toMatch(/knowledge management/i);
    expect(text).toMatch(/process improvement/i);
    expect(text).toMatch(/automation|technical writing|product/i);
    expect(text).toMatch(/not demonstrated/i);

    await expect(page.locator('a[href*="/freebies"]').first()).toBeVisible();
    await expect(page.locator('a[href*="#contact"], .open-inquiry-btn:visible').first()).toBeVisible();

    await checkErrors();
  });

  test('N5 Canonical attribution, QR/sharing asset & VAFH footer link', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/');

    const vafhLink = page.locator('footer a[href*="remotejobs-ph.pages.dev"]').first();
    await expect(vafhLink).toBeVisible();
    const rel = (await vafhLink.getAttribute('rel')) || '';
    expect(rel).toContain('noopener');

    await expect(page.locator('footer a[href*="/freebies/feed.xml"]').first()).toBeVisible();
    await expect(page.locator('footer a[href*="/freebies/about"]').first()).toBeVisible();

    let totalQrCount = 0;
    for (const pageUrl of ['/freebies/about/', '/work/ai-freebies-river/']) {
      await page.goto(pageUrl);
      const fullText = await page.locator('body').innerText();
      expect(fullText).toMatch(/Cyrus Alcala/i);
      expect(fullText).toMatch(/cyrusalcala\.com\/freebies|\/freebies\//i);

      const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
      expect(ogImage).toMatch(/^https?:\/\//);
      const localOg = ogImage.replace('https://cyrusalcala.com', BASE_URL);
      const ogRes = await request.get(localOg);
      expect(ogRes.status()).toBe(200);

      const qrAssets = page.locator('img[src*="qr"], img[alt*="qr" i], a[href*="qr"], svg[aria-label*="qr" i], [data-qr]');
      const count = await qrAssets.count();
      totalQrCount += count;
      for (let i = 0; i < count; i++) {
        const el = qrAssets.nth(i);
        const tag = await el.evaluate((n) => n.tagName.toLowerCase());
        if (tag === 'img') {
          const src = await el.getAttribute('src');
          expect(src).toBeTruthy();
          if (src && !src.startsWith('data:')) {
            const localUrl = new URL(src.replace(/^https:\/\/cyrusalcala\.com/, ''), BASE_URL).href;
            const res = await request.get(localUrl);
            expect(res.status()).toBe(200);
          }
          const loaded = await el.evaluate((img) => img.complete && img.naturalWidth > 0);
          expect(loaded).toBe(true);
        } else if (tag === 'a') {
          const href = await el.getAttribute('href');
          expect(href).toBeTruthy();
          if (href && !href.startsWith('data:')) {
            const localUrl = new URL(href.replace(/^https:\/\/cyrusalcala\.com/, ''), BASE_URL).href;
            const res = await request.get(localUrl);
            expect(res.status()).toBe(200);
          }
        } else if (tag === 'svg') {
          const box = await el.boundingBox();
          expect(box).toBeTruthy();
          expect(box.width).toBeGreaterThan(0);
          expect(box.height).toBeGreaterThan(0);
        } else {
          const box = await el.boundingBox();
          expect(box).toBeTruthy();
          expect(box.width).toBeGreaterThan(0);
          expect(box.height).toBeGreaterThan(0);
          const innerImg = el.locator('img').first();
          if ((await innerImg.count()) > 0) {
            const loaded = await innerImg.evaluate((img) => img.complete && img.naturalWidth > 0);
            expect(loaded).toBe(true);
          }
          const innerSvg = el.locator('svg').first();
          if ((await innerSvg.count()) > 0) {
            const svgBox = await innerSvg.boundingBox();
            expect(svgBox).toBeTruthy();
            expect(svgBox.width).toBeGreaterThan(0);
            expect(svgBox.height).toBeGreaterThan(0);
          }
        }
      }
    }
    expect(totalQrCount).toBeGreaterThan(0);

    await checkErrors();
  });

  test('Q17 Portfolio routes non-regression', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    const expectedH1s = [
      ['/', /Get a website your business is proud to/i],
      ['/work/', /Real builds/i],
      ['/services/', /Websites and digital tools/i],
      ['/about/', /Your goals/i],
      ['/hire/', /Experience you\s*can review/i],
    ];

    for (const [route, pattern] of expectedH1s) {
      const res = await page.goto(route);
      expect(res?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(page);
      const h1 = ((await page.locator('h1').first().innerText()) || '').replace(/\s+/g, ' ').trim();
      expect(h1).toMatch(pattern);
    }

    await page.goto('/');
    for (const footerHref of ['/work/', '/services/', '/about/', '/hire/', '/lab/', '/freebies/']) {
      await expect(page.locator(`footer a[href*="${footerHref}"]`).first()).toBeVisible();
    }

    const labRes = await page.goto('/lab/');
    expect(labRes?.status()).toBe(200);
    await expect(page.locator('#projectField')).toBeVisible();
    await expect(page.locator('#realButton')).toBeVisible();
    await expect(page.locator('#funButton')).toBeVisible();
    await expect(page.locator('header.masthead')).toHaveCount(0);
    await expect(page.locator('footer#contact')).toHaveCount(0);

    const notFoundRes = await page.goto('/404/');
    expect(notFoundRes?.status()).toBe(200);
    await assertSingleH1AndMainLandmark(page);

    const resumeRes = await request.get('/resume/', { maxRedirects: 0 });
    expect([200, 301, 302]).toContain(resumeRes.status());

    await checkErrors();
  });

  test('Q17 Existing contact flow untouched on / and /work/ai-freebies-river/', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    await page.route('https://docs.google.com/forms/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' });
    });

    for (const route of ['/', '/work/ai-freebies-river/']) {
      await page.goto(route);
      const trigger = page.locator('.open-inquiry-btn:visible').first();
      await expect(trigger).toBeVisible();
      await trigger.click();

      const dialog = page.locator('#inquiry-dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute('aria-modal', 'true');
      await expect(page.locator('#inquiry-name')).toBeVisible();
      await expect(page.locator('#inquiry-email')).toBeVisible();
      await expect(page.locator('#inquiry-details')).toBeVisible();
      await expect(dialog.locator('input[type="radio"]').first()).toBeVisible();
      await expect(dialog.locator('form[action*="docs.google.com/forms"]')).toHaveCount(1);
      await expect(dialog.locator('.form-fallback-note a[href*="docs.google.com"]')).toBeVisible();

      // Empty submit triggers validation alert without leaving the page or showing success
      const urlBefore = page.url();
      let alertMessage = '';
      const dialogHandled = new Promise((resolve) => {
        page.once('dialog', async (dlg) => {
          alertMessage = dlg.message();
          await dlg.dismiss();
          resolve();
        });
      });
      await dialog.locator('button[type="submit"]').click();
      await dialogHandled;
      expect(alertMessage).toMatch(/please fill in all required fields/i);

      await expect(dialog).toBeVisible();
      await expect(page.locator('#inquiry-success')).toBeHidden();
      expect(page.url()).toBe(urlBefore);

      await page.keyboard.press('Escape');
      await expect(dialog).not.toBeVisible();
    }

    await checkErrors();
  });
});

test.describe('Tier 2 — Cold Access, Isolation, Boundaries & Mobile/A11y', () => {
  test('Cold incognito direct access to /work/ai-freebies-river/ and /freebies/about/', async ({ browser }) => {
    for (const route of ['/work/ai-freebies-river/', '/freebies/about/']) {
      const ctx = await browser.newContext({ baseURL: BASE_URL });
      const p = await ctx.newPage();
      try {
        const res = await p.goto(route);
        expect(res?.status()).toBe(200);
        await assertSingleH1AndMainLandmark(p);
        await expect(p.getByText(/sign in|log in|access denied/i)).toHaveCount(0);
      } finally {
        await ctx.close();
      }
    }
  });

  test('Namespace isolation (/lab/ vs /freebies/lab/)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    await page.goto('/lab/');
    const portfolioLabAssets = await page.evaluate(() =>
      [...document.querySelectorAll('link[rel="stylesheet"], script[src]')]
        .map((el) => el.getAttribute('href') || el.getAttribute('src') || '')
    );
    expect(portfolioLabAssets.some((u) => u.includes('/freebies/'))).toBe(false);

    await page.goto('/freebies/lab/');
    await expect(page.locator('#projectField')).toHaveCount(0);
    await expect(page.locator('#funField')).toHaveCount(0);
    await expect(page.locator('main#main')).toBeVisible();

    await checkErrors();
  });

  test('Case study negative boundary checks', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    await page.goto('/work/ai-freebies-river/');
    const caseText = await page.locator('main').innerText();
    expect(caseText).not.toMatch(/GITHUB_TOKEN|OPENROUTER_API_KEY|TURSO_AUTH_TOKEN|sk-or-|hypercore/i);

    for (const publicRoute of ['/freebies/', '/freebies/learn/']) {
      await page.goto(publicRoute);
      const txt = await page.locator('main').innerText();
      expect(txt).not.toMatch(/role-to-evidence|not demonstrated/i);
    }

    await checkErrors();
  });

  test('Portfolio /work/ existing case studies intact', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/work/');

    const existingCases = [
      '/work/hvac-ad-crew/',
      '/work/va-freelance-hub/',
      '/work/techwriter-bot/',
      '/work/cyrusalcala/',
      '/work/video/',
    ];

    for (const href of existingCases) {
      await expect(page.locator(`main a[href="${href}"]`).first()).toBeVisible();
    }

    for (const href of existingCases) {
      const res = await page.goto(href);
      expect(res?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(page);
    }

    await checkErrors();
  });

  test('Mobile (320, 390) + Axe scan on /freebies/about/, /work/ai-freebies-river/, and /', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const vp of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(vp);
      for (const route of ['/freebies/about/', '/work/ai-freebies-river/', '/']) {
        await page.goto(route);
        await assertNoHorizontalOverflow(page);
        if (route.startsWith('/freebies/')) {
          await assertMinimumTapTargets(
            page,
            'header.river-header a, header.river-header button, main#main a, main#main button',
            24
          );
        }
      }
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of ['/freebies/about/', '/work/ai-freebies-river/', '/']) {
      await page.goto(route);
      if (route !== '/') {
        await runAxeScan(page, { tags: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
      }
    }

    await checkErrors();
  });
});
