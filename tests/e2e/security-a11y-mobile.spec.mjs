import { test, expect } from '@playwright/test';
import {
  MOBILE_VIEWPORTS,
  DESKTOP_VIEWPORTS,
  VIEWPORT_DIMENSIONS,
  fetchCatalogIndex,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
} from './helpers/opaque.mjs';

const extractResources = (data) => (Array.isArray(data) ? data : (data?.resources || data?.items || []));

const toWidth = (vp) => (typeof vp === 'number' ? vp : vp.width);

test.describe('Tier 1 — Security, CSP, WCAG 2.2 AA & 8-Breakpoint Matrix (S2, S3, F9, Q15)', () => {
  test('S2 External link safety (rel="noopener noreferrer") & http/https URL scheme allowlist', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    for (const r of resources) {
      expect(r.canonical_url).toMatch(/^https?:\/\//i);
      if (r.contributor?.url) {
        expect(r.contributor.url).toMatch(/^https?:\/\//i);
      }
    }

    const routes = [
      '/freebies/',
      '/freebies/catalog/',
      '/freebies/collections/',
      '/freebies/about/',
      `/freebies/r/${resources[0].slug}/`,
    ];

    for (const route of routes) {
      await page.goto(route);
      const links = await page.evaluate(() =>
        [...document.querySelectorAll('a[href]')].map((a) => ({
          href: a.getAttribute('href') || '',
          target: a.getAttribute('target') || '',
          rel: (a.getAttribute('rel') || '').toLowerCase(),
        }))
      );

      for (const link of links) {
        expect(link.href.trim().toLowerCase()).not.toMatch(/^(javascript|data|vbscript|file):/);
        if (link.target === '_blank' && /^https?:\/\//i.test(link.href)) {
          expect(link.rel).toContain('noopener');
          expect(link.rel).toContain('noreferrer');
        }
      }
    }

    await checkErrors();
  });

  test('S3 CSP header & security headers on /freebies/* + DOM CSP readiness', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const cspViolations = [];

    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push(`${e.violatedDirective}:${e.blockedURI}`);
      });
    });

    const freebiesRoutes = ['/freebies/', '/freebies/catalog/', '/freebies/lab/'];
    for (const route of freebiesRoutes) {
      const apiRes = await request.get(route);
      expect(apiRes.status()).toBe(200);
      const headers = apiRes.headers();
      expect(headers['content-security-policy']).toBeTruthy();
      expect(headers['x-content-type-options']?.toLowerCase()).toBe('nosniff');
      expect(headers['x-frame-options']?.toUpperCase()).toBe('SAMEORIGIN');
      expect(headers['referrer-policy']).toBeTruthy();

      await page.goto(route);
      const violations = await page.evaluate(() => window.__cspViolations || []);
      cspViolations.push(...violations);

      const unsafeDomNodes = await page.evaluate(() => {
        const inlineScripts = [...document.querySelectorAll('script:not([src])')]
          .filter((s) => {
            const type = (s.getAttribute('type') || '').toLowerCase();
            return type !== 'application/json' && type !== 'application/ld+json';
          }).length;

        const inlineHandlers = [...document.querySelectorAll('*')].filter((el) =>
          [...el.attributes].some((attr) => /^on[a-z]+$/i.test(attr.name))
        ).length;

        return { inlineScripts, inlineHandlers };
      });

      expect(unsafeDomNodes.inlineScripts).toBe(0);
      expect(unsafeDomNodes.inlineHandlers).toBe(0);
    }

    expect(cspViolations).toEqual([]);
    await checkErrors();
  });

  test('Q15 @axe-core/playwright WCAG 2.2 AA scan across 14 key routes', async ({ page, request }) => {
    test.setTimeout(90_000);
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    await page.goto('/freebies/collections/');
    const kitHref = await page.locator('main a[href^="/freebies/kits/"]:not([href="/freebies/kits/"])').first().getAttribute('href');
    expect(kitHref).toBeTruthy();

    const routes = [
      '/freebies/',
      '/freebies/catalog/',
      '/freebies/start/',
      '/freebies/learn/',
      '/freebies/earn/',
      '/freebies/collections/',
      `/freebies/r/${resources[0].slug}/`,
      kitHref,
      '/freebies/lab/',
      '/freebies/about/',
      '/freebies/latest/',
      '/freebies/recap/',
      '/freebies/saved/',
      '/work/ai-freebies-river/',
    ];

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const route of routes) {
      expect((await request.get(route)).status()).toBe(200);
      const navigation = await page.goto(route);
      expect([200, 304]).toContain(navigation?.status());
      await assertSingleH1AndMainLandmark(page);
      await runAxeScan(page, { tags: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
    }

    await checkErrors();
  });

  test('F9 & Q15 Responsive 8-breakpoint matrix (320..1440) overflow & tap targets', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    const routes = [
      '/freebies/',
      '/freebies/catalog/',
      '/freebies/learn/',
      '/freebies/lab/',
      `/freebies/r/${resources[0].slug}/`,
    ];

    for (const vp of [...MOBILE_VIEWPORTS, ...DESKTOP_VIEWPORTS]) {
      const width = toWidth(vp);
      const dimensions = VIEWPORT_DIMENSIONS[width] || { width, height: 800 };
      await page.setViewportSize(dimensions);

      for (const route of routes) {
        await page.goto(route);
        await assertNoHorizontalOverflow(page);

        if (width <= 430) {
          await assertMinimumTapTargets(
            page,
            'header.river-header a, header.river-header button, header.river-header summary, main#main a, main#main button, main#main input, main#main select, main#main summary',
            24
          );
        }
      }
    }

    await page.setViewportSize(VIEWPORT_DIMENSIONS[360]);
    await page.goto('/freebies/');
    const menuToggle = page
      .locator('header button[aria-label*="menu" i], header summary, header button:has-text("Menu")')
      .first();
    await expect(menuToggle).toBeVisible();
    await menuToggle.click();

    await expect(page.locator('header details a[href^="/freebies/earn/"]').first()).toBeVisible();
    await expect(page.locator('header details a[href^="/freebies/connect/"]').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.keyboard.press('Escape');
    await expect(page.locator('header details a[href^="/freebies/earn/"]').first()).not.toBeVisible();

    await checkErrors();
  });

  test('Q15 Keyboard-only navigation & prefers-reduced-motion + living river pause', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/freebies/');

    // Skip link focus + activation
    await page.keyboard.press('Tab');
    const skipLink = page.locator('a[href="#main"]').first();
    await expect(skipLink).toBeFocused();
    await page.keyboard.press('Enter');

    // Tab traversal across interactive controls without focus traps
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
    }
    const activeTag = await page.evaluate(() => document.activeElement?.tagName?.toLowerCase());
    expect(['a', 'button', 'input', 'select', 'summary', 'main']).toContain(activeTag);

    const countRunningRiverAnimations = () =>
      page.evaluate(() => {
        const animated = [
          ...document.querySelectorAll('[class*="river"], [class*="wave"], [class*="flow"], [data-river-anim], svg, svg *'),
        ];
        return animated.filter((el) => {
          const s = getComputedStyle(el);
          return s.animationName !== 'none' && s.animationPlayState === 'running' && parseFloat(s.animationDuration) > 0.05;
        }).length;
      });

    // Reduced motion must pause/disable decorative river animation
    expect(await countRunningRiverAnimations()).toBe(0);

    // Normal motion + explicit Pause toggle stops decorative animations
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/freebies/');
    const runningBefore = await countRunningRiverAnimations();
    expect(runningBefore).toBeGreaterThan(0);

    const pauseBtn = page.getByRole('button', { name: /pause|animation|motion/i }).first();
    await expect(pauseBtn).toBeVisible();
    await pauseBtn.click();
    expect(await pauseBtn.getAttribute('aria-pressed')).toBe('true');

    const runningAfter = await countRunningRiverAnimations();
    expect(runningAfter).toBe(0);

    await checkErrors();
  });
});

test.describe('Tier 2 — XSS Hardening, CSP Isolation & Narrow Mobile Resilience', () => {
  test('S2 XSS injection via catalog search query URL & home search', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    let dialogTriggered = false;
    page.on('dialog', () => {
      dialogTriggered = true;
    });

    const payloads = [
      '<script>window.__xss=1</script>',
      '"><img src=x onerror="window.__xss=2">',
      '<svg onload="window.__xss=3">',
    ];

    for (const payload of payloads) {
      await page.goto(`/freebies/catalog/?q=${encodeURIComponent(payload)}`);
      expect(dialogTriggered).toBe(false);
      expect(await page.evaluate(() => window.__xss)).toBeUndefined();
      await expect(page.locator('main script:not([type="application/json"]), main img[onerror], main svg[onload]')).toHaveCount(0);
    }

    await page.goto('/freebies/');
    const homeSearch = page.locator('main input[type="search"], main input[name="q"]').first();
    await expect(homeSearch).toBeVisible();
    await homeSearch.fill(payloads[1]);
    await homeSearch.press('Enter');
    await expect(page).toHaveURL(/\/freebies\/catalog/);
    expect(dialogTriggered).toBe(false);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('main script:not([type="application/json"]), main img[onerror], main svg[onload]')).toHaveCount(0);

    await checkErrors();
  });

  test('S2 XSS injection in AI Lab inputs & localStorage bookmarks', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    let dialogTriggered = false;
    page.on('dialog', () => {
      dialogTriggered = true;
    });

    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.length).toBeGreaterThan(0);

    await page.goto('/freebies/lab/');
    const firstLabHref = await page.locator('main a[href^="/freebies/lab/"]:not([href="/freebies/lab/"])').first().getAttribute('href');
    expect(firstLabHref).toBeTruthy();

    await page.goto(firstLabHref);
    const labInputs = page.locator('main textarea:not([readonly]), main input[type="text"]');
    expect(await labInputs.count()).toBeGreaterThan(0);
    const labInput = labInputs.first();
    await expect(labInput).toBeVisible();
    const xssPayload = '"><img src=x onerror="window.__xss=9"><script>window.__xss=8</script>';
    await labInput.fill(xssPayload);

    const labButtons = page.locator('main button');
    expect(await labButtons.count()).toBeGreaterThan(0);
    const runBtn = page.getByRole('button', { name: /run|generate|validate|format|build/i }).first();
    if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
      await runBtn.click();
    }

    expect(dialogTriggered).toBe(false);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('main script:not([type="application/json"]), main img[onerror], main svg[onload]')).toHaveCount(0);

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

    const bookmarkXssPayload = '<svg onload="window.__xss=4">';
    const mutationKind = await page.evaluate(
      ({ key, payload, fallbackSlug, fallbackId }) => {
        const existing = localStorage.getItem(key);
        let parsed = null;
        try {
          parsed = JSON.parse(existing || 'null');
        } catch {
          parsed = null;
        }

        const mutateArray = (arr) => {
          if (arr.length > 0 && typeof arr[0] === 'string') {
            arr.push(payload);
            return 'string-array';
          }
          if (arr.length > 0 && arr[0] && typeof arr[0] === 'object') {
            arr[0].title = `${arr[0].title || 'Saved'} ${payload}`;
            return 'object-array';
          }
          arr.push({
            stable_id: fallbackId || fallbackSlug,
            slug: fallbackSlug,
            title: payload,
          });
          return 'object-array';
        };

        if (Array.isArray(parsed)) {
          const kind = mutateArray(parsed);
          localStorage.setItem(key, JSON.stringify(parsed));
          return kind;
        }

        if (parsed && typeof parsed === 'object') {
          const listKey = ['items', 'resources', 'bookmarks', 'saved', 'slugs'].find((k) =>
            Array.isArray(parsed[k])
          );
          if (listKey) {
            const kind = mutateArray(parsed[listKey]);
            localStorage.setItem(key, JSON.stringify(parsed));
            return kind;
          }
          if (parsed.slug || parsed.stable_id || parsed.title) {
            parsed.title = `${parsed.title || 'Saved'} ${payload}`;
            localStorage.setItem(key, JSON.stringify(parsed));
            return 'object-array';
          }
        }

        localStorage.setItem(
          key,
          JSON.stringify([{ stable_id: fallbackId || fallbackSlug, slug: fallbackSlug, title: payload }])
        );
        return 'object-array';
      },
      {
        key: realKey,
        payload: bookmarkXssPayload,
        fallbackSlug: resources[0].slug,
        fallbackId: resources[0].stable_id || resources[0].slug,
      }
    );

    await page.goto('/freebies/saved/');
    expect(dialogTriggered).toBe(false);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator('main script:not([type="application/json"]), main img[onerror], main svg[onload]')).toHaveCount(0);
    const savedMainText = await page.locator('main').innerText();
    if (mutationKind === 'object-array') {
      expect(savedMainText).toContain('<svg');
    } else {
      expect(savedMainText).toContain(resources[0].title);
    }

    await checkErrors();
  });

  test('S3 CSP isolation — portfolio headers, /, /resume/ & contact dialog unbroken', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const cspErrors = [];

    await page.addInitScript(() => {
      window.__portfolioCsp = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__portfolioCsp.push(e.violatedDirective);
      });
    });

    const homeRes = await request.get('/');
    expect(homeRes.status()).toBe(200);
    const homeHeaders = homeRes.headers();
    expect(homeHeaders['x-content-type-options']?.toLowerCase()).toBe('nosniff');
    expect(homeHeaders['x-frame-options']?.toUpperCase()).toBe('SAMEORIGIN');
    expect(homeHeaders['referrer-policy']?.toLowerCase()).toBe('strict-origin-when-cross-origin');
    expect(homeHeaders['content-security-policy']).toBeUndefined();

    await page.goto('/');
    await expect(page.locator('header.masthead, header a[href="/work/"]').first()).toBeVisible();
    await page.locator('.open-inquiry-btn:visible').first().click();
    await expect(page.locator('#inquiry-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#inquiry-dialog')).not.toBeVisible();

    const violations = await page.evaluate(() => window.__portfolioCsp || []);
    cspErrors.push(...violations);
    expect(cspErrors).toEqual([]);

    const resumeRes = await request.get('/resume/', { maxRedirects: 0 });
    expect([200, 301, 302]).toContain(resumeRes.status());

    await checkErrors();
  });

  test('S2 Feed & JSON endpoint XSS/leakage check', async ({ request }) => {
    for (const endpoint of ['/freebies/feed.xml', '/freebies/data/catalog.json', '/freebies/data/version.json']) {
      const res = await request.get(endpoint);
      expect(res.status()).toBe(200);
      const body = await res.text();
      expect(body).not.toMatch(/<script\b/i);
      expect(body).not.toMatch(/javascript:/i);
      expect(body).not.toMatch(/GITHUB_TOKEN|TURSO_|CLOUDFLARE_|OPENROUTER_API_KEY|ghp_|sk-or-/);
    }
  });

  test('F9 Mobile narrow 320x568 overflow & modal/menu Escape handling', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.setViewportSize(VIEWPORT_DIMENSIONS[320]);
    await page.goto('/freebies/');

    await assertNoHorizontalOverflow(page);
    const menuTrigger = page
      .locator('header button[aria-label*="menu" i], header summary, header button:has-text("Menu")')
      .first();
    await expect(menuTrigger).toBeVisible();
    await menuTrigger.click();

    await assertNoHorizontalOverflow(page);
    await expect(page.locator('header details a[href^="/freebies/earn/"]').first()).toBeVisible();
    await expect(page.locator('header details a[href^="/freebies/connect/"]').first()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('header details a[href^="/freebies/earn/"]').first()).not.toBeVisible();

    await checkErrors();
  });
});
