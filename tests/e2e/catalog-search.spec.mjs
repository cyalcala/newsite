import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  VIEWPORT_DIMENSIONS,
  fetchCatalogIndex,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

async function getUniqueResourcePaths(page) {
  const rawHrefs = await page
    .locator('main#main a[href*="/freebies/r/"]')
    .evaluateAll((els) => els.map((a) => a.getAttribute('href') || ''));
  const seen = new Set();
  for (const href of rawHrefs) {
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

test.describe('Catalog & Search — Tier 1 (Happy Path)', () => {
  test('F21, F24: Catalog exposes a single search box and outcome-intent / synonym queries return matching results', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    // Single search box discipline (F24)
    const searchInputs = page.locator('input[type="search"], input[role="searchbox"], input[name="q"]');
    await expect(searchInputs).toHaveCount(1);

    const searchInput = searchInputs.first();
    const initialHrefs = await getUniqueResourcePaths(page);
    expect(initialHrefs.length).toBeGreaterThan(0);

    // Keyword search from catalog
    const sampleTitleWord = String(catalog.resources[0].title || 'AI')
      .split(/\s+/)
      .find((w) => w.length >= 3) || 'AI';

    await searchInput.fill(sampleTitleWord);
    await searchInput.press('Enter');
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(sampleTitleWord)}`, 'i'));

    await expect
      .poll(async () => (await getUniqueResourcePaths(page)).length, {
        message: `Search for "${sampleTitleWord}" must render matching items`,
      })
      .toBeGreaterThan(0);
    await expect(page.locator('main#main')).toContainText(new RegExp(sampleTitleWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));

    // Outcome/synonym phrase search ("no GPU" + catalog-backed outcome/synonym query) updates URL and strictly returns >0 matching results
    const hasAudioResource = catalog.resources.some((r) => {
      const haystack = [
        r.title,
        r.summary,
        ...(Array.isArray(r.tags) ? r.tags : []),
        ...(Array.isArray(r.use_cases) ? r.use_cases : []),
        ...(Array.isArray(r.categories) ? r.categories : []),
      ]
        .filter(Boolean)
        .join(' ');
      return /noise|denoise|audio|voice|podcast|speech|microphone/i.test(haystack);
    });
    const dynamicOutcomePhrase =
      catalog.resources.find((r) => Array.isArray(r.use_cases) && r.use_cases[0])?.use_cases[0] ||
      catalog.resources.find((r) => Array.isArray(r.tags) && r.tags[0])?.tags[0] ||
      catalog.resources.find((r) => Array.isArray(r.categories) && r.categories[0])?.categories[0] ||
      'free';
    const outcomePhrases = ['no GPU', hasAudioResource ? 'remove background noise' : dynamicOutcomePhrase];

    for (const phrase of outcomePhrases) {
      await searchInput.fill(phrase);
      await searchInput.press('Enter');
      const expectedParam = encodeURIComponent(phrase).replace(/%20/g, '(\\+|%20)');
      await expect(page).toHaveURL(new RegExp(`q=${expectedParam}`, 'i'));

      await expect
        .poll(async () => (await getUniqueResourcePaths(page)).length, {
          message: `Expected matching results for outcome query "${phrase}"`,
        })
        .toBeGreaterThan(0);
    }

    checkErrors();
  });

  test('F22: Filters update URL query parameters and persist both control state and results across page reload', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    await expect
      .poll(async () => (await getUniqueResourcePaths(page)).length)
      .toBeGreaterThan(0);

    await page.locator('summary').filter({ hasText: 'Filters and sorting' }).click();
    const journeySelect = page.locator('select[name="journey"], [data-filter="journey"] select').first();
    const journeyChip = page.locator('a[href*="journey="], button[data-filter="journey"]').first();

    let chosenJourney = null;
    if (await journeySelect.isVisible()) {
      const options = await journeySelect.locator('option').evaluateAll((opts) =>
        opts.map((o) => o.value).filter((v) => v && v !== 'all')
      );
      expect(options.length).toBeGreaterThan(0);
      chosenJourney = options[0];
      await journeySelect.selectOption(chosenJourney);
      await expect(page).toHaveURL(new RegExp(`journey=${chosenJourney}`));
    } else {
      await expect(journeyChip).toBeVisible();
      await journeyChip.click();
      await expect(page).toHaveURL(/journey=/);
      chosenJourney = new URL(page.url()).searchParams.get('journey');
    }

    await page.waitForLoadState('networkidle');
    await expect
      .poll(async () => (await getUniqueResourcePaths(page)).length)
      .toBeGreaterThan(0);
    const urlAfterFilter = page.url();
    const beforeLinks = await getUniqueResourcePaths(page);
    expect(beforeLinks.length).toBeGreaterThan(0);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    expect(page.url()).toBe(urlAfterFilter);

    if (await journeySelect.isVisible() && chosenJourney) {
      await expect(journeySelect).toHaveValue(chosenJourney);
    }
    await expect.poll(async () => getUniqueResourcePaths(page)).toEqual(beforeLinks);

    checkErrors();
  });

  test('F22: Back navigation from resource detail preserves catalog query/filter state, rendered results, and scroll context', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const currentViewport = page.viewportSize();
    await page.setViewportSize({
      width: currentViewport?.width || 1280,
      height: 480,
    });

    await page.goto(`${BASE_URL}/freebies/catalog/?journey=learn`, { waitUntil: 'load' });
    await page.waitForLoadState('networkidle');

    await expect
      .poll(async () => (await getUniqueResourcePaths(page)).length)
      .toBeGreaterThan(0);
    const beforeLinks = await getUniqueResourcePaths(page);

    await page.evaluate(() => {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo(0, Math.min(500, maxScroll));
    });
    const targetLink = page.locator('main#main a[href*="/freebies/r/"]').last();
    await expect(targetLink).toBeVisible();
    await targetLink.scrollIntoViewIfNeeded();

    const scrollState = await page.evaluate(() => ({
      scrollY: window.scrollY,
      maxScroll: document.documentElement.scrollHeight - window.innerHeight,
    }));
    if (scrollState.maxScroll > 50) {
      expect(scrollState.scrollY, 'Page must scroll past 0 when vertical overflow > 50px').toBeGreaterThan(0);
    }

    await targetLink.click();
    await page.waitForURL(/\/freebies\/r\/[^/]+\/?$/);
    await assertSingleH1AndMainLandmark(page);

    await page.goBack({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/freebies\/catalog\/.*journey=learn/);
    await page.waitForLoadState('networkidle');

    await expect.poll(async () => getUniqueResourcePaths(page)).toEqual(beforeLinks);

    if (scrollState.scrollY > 0) {
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThanOrEqual(Math.max(1, Math.floor(scrollState.scrollY * 0.5)));
    } else if (scrollState.maxScroll === 0) {
      const postBackMaxScroll = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight
      );
      expect(postBackMaxScroll).toBeLessThanOrEqual(0);
    } else {
      const postBackMaxScroll = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight
      );
      expect(postBackMaxScroll).toBeLessThanOrEqual(50);
    }

    checkErrors();
  });

  test('F26: Catalog supports sorting, compact developer mode toggle, and pagination semantics', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });

    const page1Hrefs = await getUniqueResourcePaths(page);
    expect(page1Hrefs.length).toBeGreaterThan(0);

    // Sort control (select or role button/tab)
    await page.locator('summary').filter({ hasText: 'Filters and sorting' }).click();
    const sortSelect = page.locator('select[name="sort"]').first();
    const sortTabOrBtn = page.getByRole('button', { name: /sort/i }).first();
    if (await sortSelect.isVisible()) {
      const sortValues = await sortSelect.locator('option').evaluateAll((opts) =>
        opts.map((o) => o.value).filter(Boolean)
      );
      expect(sortValues.length).toBeGreaterThan(1);
      const targetSort = sortValues[sortValues.length - 1];
      const urlBeforeSort = page.url();
      await sortSelect.selectOption(targetSort);
      const afterSortHrefs = await getUniqueResourcePaths(page);
      expect(
        page.url() !== urlBeforeSort || JSON.stringify(afterSortHrefs) !== JSON.stringify(page1Hrefs),
        'Changing sort must update URL or visible item ordering'
      ).toBe(true);
    } else {
      await expect(sortTabOrBtn, 'Catalog must expose a sort control').toBeVisible();
      const urlBeforeSort = page.url();
      await sortTabOrBtn.click();
      const afterSortHrefs = await getUniqueResourcePaths(page);
      expect(
        page.url() !== urlBeforeSort || JSON.stringify(afterSortHrefs) !== JSON.stringify(page1Hrefs),
        'Activating sort control must update URL or visible item ordering'
      ).toBe(true);
    }

    // Compact developer view toggle must produce an observable DOM/ARIA/attribute/URL change
    const compactToggle = page
      .locator('button, input[type="checkbox"], a')
      .filter({ hasText: /compact|developer|list view/i })
      .first();
    await expect(compactToggle, 'Catalog must offer a compact/developer list mode toggle').toBeVisible();
    const beforeCompact = await compactToggle.evaluate((el) => ({
      ariaPressed: el.getAttribute('aria-pressed'),
      checked: el instanceof HTMLInputElement ? el.checked : null,
      className: el.className,
      mainClass: document.querySelector('main#main')?.className || '',
      mainDataView: document.querySelector('main#main')?.getAttribute('data-view') || '',
      url: window.location.href,
    }));
    await compactToggle.click();
    const afterCompact = await compactToggle.evaluate((el) => ({
      ariaPressed: el.getAttribute('aria-pressed'),
      checked: el instanceof HTMLInputElement ? el.checked : null,
      className: el.className,
      mainClass: document.querySelector('main#main')?.className || '',
      mainDataView: document.querySelector('main#main')?.getAttribute('data-view') || '',
      url: window.location.href,
    }));
    expect(
      afterCompact.ariaPressed !== beforeCompact.ariaPressed ||
        afterCompact.checked !== beforeCompact.checked ||
        afterCompact.className !== beforeCompact.className ||
        afterCompact.mainClass !== beforeCompact.mainClass ||
        afterCompact.mainDataView !== beforeCompact.mainDataView ||
        afterCompact.url !== beforeCompact.url,
      'Clicking compact developer mode toggle must cause an observable DOM, ARIA, attribute, or URL change'
    ).toBe(true);

    // List semantics & pagination
    const listSemanticsCount = await page.locator('main#main ul, main#main ol, main#main [role="list"]').count();
    expect(listSemanticsCount, 'Catalog results must use semantic list markup').toBeGreaterThan(0);

    const nextPageBtn = page
      .locator('a[href*="page="], button, a[href*="cursor="]')
      .filter({ hasText: /next|page 2|load more|^2$/i })
      .first();
    const nonTrialCount = catalog.resources.filter(
      (r) => (r.access?.class || r.access_class) !== 'free_trial'
    ).length;
    if (nonTrialCount > page1Hrefs.length || (await nextPageBtn.isVisible())) {
      await expect(nextPageBtn, 'Multi-page catalog must display pagination control').toBeVisible();
      const beforePageHrefs = await getUniqueResourcePaths(page);
      await nextPageBtn.click();
      await expect(page).toHaveURL(/page=2|cursor=/);
      await expect.poll(async () => (await getUniqueResourcePaths(page)).length).toBeGreaterThan(0);
      const page2Hrefs = await getUniqueResourcePaths(page);
      expect(page2Hrefs).not.toEqual(beforePageHrefs);
    }

    checkErrors();
  });

  test('F25, C2: Free trials are excluded from default catalog view unless explicitly opted in', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    // Verify default built catalog.json contains zero free_trial, paid_only, or expired items
    const disallowedInDefault = catalog.resources.filter((r) => {
      const cls = r.access?.class || r.access_class || '';
      return cls === 'free_trial' || cls === 'paid_only' || cls === 'expired';
    });
    expect(disallowedInDefault, 'Active default catalog must have zero free_trial/paid_only/expired items').toEqual([]);

    // Inspect real default rendered view (visible text/badges rather than attribute coupling)
    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');
    const defaultBadgesText = await page
      .locator('main#main [class*="badge" i], main#main [class*="pill" i], main#main [class*="tag" i]')
      .allInnerTexts();
    const hasTrialBadge = defaultBadgesText.some((t) => /\b(free[- ]?trial|paid[- ]?only|expired)\b/i.test(t));
    expect(hasTrialBadge, 'Default catalog cards must not show free_trial/paid_only/expired badges').toBe(false);

    // Deterministic verification with a simulated trial entry in catalog.json
    const trialSlug = 'e2e-simulated-trial-tool';
    await page.route('**/freebies/data/catalog.json*', async (route) => {
      const augmented = {
        ...catalog,
        resources: [
          ...catalog.resources,
          {
            ...catalog.resources[0],
            stable_id: 'sim-trial-1',
            slug: trialSlug,
            title: 'Simulated Time-Limited Trial Tool',
            summary: '7-day trial fixture to test opt-in exclusion.',
            access_class: 'free_trial',
            access_limits: '7-day trial only',
            default_visible: false,
          },
        ],
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(augmented),
      });
    });

    const catalogResPromise = page.waitForResponse(
      (res) => res.url().includes('/freebies/data/catalog.json') && res.status() === 200
    );
    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    await catalogResPromise;
    await page.waitForLoadState('networkidle');
    await expect
      .poll(async () => (await getUniqueResourcePaths(page)).length)
      .toBeGreaterThan(0);
    await expect(page.locator('main#main')).not.toContainText('Simulated Time-Limited Trial Tool');

    // Locate access/trial opt-in control (fail loudly if missing)
    await page.locator('summary').filter({ hasText: 'Filters and sorting' }).click();
    const accessSelect = page.locator('select[name*="access" i]').first();
    const trialToggle = page
      .locator('input[type="checkbox"][name*="trial" i], input[value*="trial" i], button, label')
      .filter({ hasText: /trial/i })
      .first();

    const hasAccessSelect = (await accessSelect.count()) > 0 && (await accessSelect.isVisible());
    const hasTrialToggle = (await trialToggle.count()) > 0 && (await trialToggle.isVisible());
    expect(
      hasAccessSelect || hasTrialToggle,
      'Catalog must expose an explicit access/trial opt-in filter control'
    ).toBe(true);

    if (hasTrialToggle) {
      await page.getByRole('checkbox', { name: /include.*trial/i }).check();
    } else {
      const trialOpt = await accessSelect
        .locator('option')
        .evaluateAll((opts) => opts.find((o) => /trial/i.test(o.value) || /trial/i.test(o.textContent || ''))?.value || '');
      expect(trialOpt, 'Access select must include a trial opt-in option').toBeTruthy();
      await accessSelect.selectOption(trialOpt);
    }

    const trialSearch = page.getByRole('searchbox');
    await trialSearch.fill('Simulated Time-Limited Trial Tool');
    await trialSearch.press('Enter');
    await expect(page.locator('main#main')).toContainText('Simulated Time-Limited Trial Tool');

    checkErrors();
  });

  test('F27: Catalog displays real active resource count matching catalog.json and honest freshness date', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const nonTrialCount = catalog.resources.filter(
      (r) => (r.access?.class || r.access_class) !== 'free_trial'
    ).length;

    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    const mainText = await page.locator('main#main').innerText();
    expect(
      mainText.includes(String(nonTrialCount)) || mainText.includes(String(catalog.resources.length)),
      `Catalog UI must display the real active count (${nonTrialCount} or ${catalog.resources.length})`
    ).toBe(true);

    // Honest timestamp/date (ISO date or Month DD, YYYY) — never fake "5m ago"
    expect(mainText).toMatch(/20\d{2}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+20\d{2}/i);

    checkErrors();
  });
});

test.describe('Catalog & Search — Tier 2 (Boundary / Negative / Error / Mobile)', () => {
  test('F23: Zero-result query displays explicit recovery guidance, broader/journey suggestions, and working reset', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    await page.goto(`${BASE_URL}/freebies/catalog/?q=zzqx-nonexistent-resource-99999`, {
      waitUntil: 'domcontentloaded',
    });

    const main = page.locator('main#main');
    await expect(main).toContainText(/no matching|no results|nothing matched|0 results/i);
    await expect(main.locator('a[href*="/freebies/learn/"], a[href*="/freebies/start/"], button:has-text("Reset"), a:has-text("Reset")').first()).toBeVisible();

    const resetBtn = main.locator('button:has-text("Reset"), a:has-text("Reset"), button:has-text("Clear")').first();
    await resetBtn.click();
    await expect(page).not.toHaveURL(/zzqx-nonexistent/);
    await expect.poll(async () => (await getUniqueResourcePaths(page)).length).toBeGreaterThan(0);

    checkErrors();
  });

  test('S2: XSS payload in ?q= query parameter is safely escaped and never executes scripts', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const xssPayload = '<img src=x onerror="window.__e2eXss=1"><script>window.__e2eXss=2</script>';

    await page.goto(`${BASE_URL}/freebies/catalog/?q=${encodeURIComponent(xssPayload)}`, {
      waitUntil: 'domcontentloaded',
    });

    const executed = await page.evaluate(() => window.__e2eXss);
    expect(executed, 'XSS payload must never execute').toBeUndefined();

    const injectedImgs = await page.locator('main#main img[src="x"]').count();
    expect(injectedImgs, 'Injected HTML tags must not be parsed into DOM').toBe(0);

    checkErrors();
  });

  test('F41: Corrupt or 500 response on /freebies/data/catalog.json degrades gracefully without blank screen or uncaught errors', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, {
      ignore: [/Failed to load resource: the server responded with a status of 500/i],
    });

    await page.route('**/freebies/data/catalog.json*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: '{invalid-json',
      })
    );

    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    await assertSingleH1AndMainLandmark(page);

    // Must still show either prerendered LKG catalog cards or an accessible retry/degraded status
    const hasCards = (await getUniqueResourcePaths(page)).length > 0;
    const hasStatus = await page
      .locator('[role="status"], [role="alert"], main#main')
      .first()
      .innerText();
    expect(hasCards || /retry|unavailable|degraded|error/i.test(hasStatus)).toBe(true);

    checkErrors();
  });

  test('F22, F23: Out-of-range page and unknown filter values handle safely with explicit recovery UI', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const res = await page.goto(
      `${BASE_URL}/freebies/catalog/?page=99999&access=nonexistent_class&type=bogus`,
      { waitUntil: 'domcontentloaded' }
    );
    expect(res?.status()).toBe(200);
    await assertSingleH1AndMainLandmark(page);

    const main = page.locator('main#main');
    const recoveryControl = main
      .locator('a[href="/freebies/catalog/"], button:has-text("Reset"), button:has-text("Clear"), a:has-text("Reset"), a:has-text("Clear")')
      .first();
    await expect(recoveryControl, 'Out-of-range/bogus filter state must show explicit reset/clear recovery UI').toBeVisible();

    checkErrors();
  });

  test('F9, F24: Mobile catalog (320px and 390px) has zero horizontal overflow and >=24px tap targets', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const vp of [320, 390]) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[vp]);
      await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
      await assertNoHorizontalOverflow(page);
      await assertMinimumTapTargets(page, 'main#main button, main#main a[href], main#main select', 24);
    }

    checkErrors();
  });

  test('F22: Keyboard-only navigation can focus search input, submit query, and reach results', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    const searchInput = page.locator('input[type="search"], input[role="searchbox"], input[name="q"]').first();
    await searchInput.focus();
    await expect(searchInput).toBeFocused();

    await page.keyboard.type('AI');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/q=AI/i);

    checkErrors();
  });
});
