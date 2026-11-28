import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  fetchCatalogIndex,
  fetchVersionJson,
  discoverJourneyLinks,
  discoverLabToolLinks,
  assertNoHorizontalOverflow,
  assertSingleH1AndMainLandmark,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

const extractResources = (data) => (Array.isArray(data) ? data : (data?.resources || data?.items || []));

const toPath = (item) => {
  const raw = typeof item === 'string' ? item : (item?.href || item?.url || item?.slug || '');
  if (!raw) return '';
  if (raw.startsWith('http')) return new URL(raw).pathname;
  return raw;
};

const installClipboardSpy = async (page, context, varName = '__copiedPrompt') => {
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

test.describe('Tier 4 — Real-World End-to-End Application Scenarios (v3/v5/v7/v8)', () => {
  test('Scenario 1: QR cold mobile landing (/freebies/ at 390x844)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });

    const startMs = Date.now();
    const res = await page.goto('/freebies/');
    expect(res?.status()).toBe(200);
    await assertSingleH1AndMainLandmark(page);
    await assertNoHorizontalOverflow(page);
    await assertNoForbiddenMockupArtifacts(page);

    // Clear above-the-fold purpose + search + primary CTA within 844px mobile fold
    const h1 = page.locator('h1').first();
    const search = page.locator('main input[type="search"], main input[name="q"]').first();
    const primaryCta = page.locator('main a[href*="/freebies/start"], main a[href*="/freebies/learn"]').first();

    await expect(h1).toBeVisible();
    await expect(search).toBeVisible();
    await expect(primaryCta).toBeVisible();

    const h1Box = await h1.boundingBox();
    const searchBox = await search.boundingBox();
    const ctaBox = await primaryCta.boundingBox();
    expect(h1Box && h1Box.height > 0 && h1Box.y < 844).toBe(true);
    expect(searchBox && searchBox.height > 0 && searchBox.y < 844).toBe(true);
    expect(ctaBox && ctaBox.height > 0 && ctaBox.y < 844).toBe(true);

    const journeys = await discoverJourneyLinks(page);
    expect(journeys.length).toBeGreaterThanOrEqual(5);

    const mainText = await page.locator('main').innerText();
    expect(mainText).not.toMatch(/\bhire me\b|recruiting dashboard|sign up to continue/i);

    // Reach a verified resource discovery in <=2 clicks within 60s
    await primaryCta.click();
    const resourceLink = page.locator('main a[href*="/freebies/r/"]').first();
    await expect(resourceLink).toBeVisible();
    await resourceLink.click();
    await expect(page).toHaveURL(/\/freebies\/r\//);
    await expect(page.locator('main a[href^="https://"]').first()).toBeVisible();
    expect(Date.now() - startMs).toBeLessThan(60_000);

    await checkErrors();
  });

  test('Scenario 2: Overwhelmed beginner -> Start Here (/freebies/start/)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/');

    const startHere = page.locator('main a[href*="/freebies/start"]').first();
    await expect(startHere).toBeVisible();
    await startHere.click();
    await expect(page).toHaveURL(/\/freebies\/start\/?/);
    await assertSingleH1AndMainLandmark(page);

    const steps = page.locator('main section');
    const stepCount = await steps.count();
    expect(stepCount).toBeGreaterThan(0);

    let totalCards = 0;
    for (let i = 0; i < stepCount; i++) {
      const cards = steps.nth(i).locator('article, [data-recommendation], li:has(a[href*="/freebies/r/"])');
      const count = await cards.count();
      if (count > 0) {
        totalCards += count;
        expect(count).toBeLessThanOrEqual(3);
      }
    }
    expect(totalCards).toBeGreaterThan(0);

    const stepText = await page.locator('main').innerText();
    expect(stepText).toMatch(/free|account|registration|cost|no account/i);
    await expect(page.locator('main a[href^="https://"], main a[href*="/freebies/r/"]').first()).toBeVisible();

    await checkErrors();
  });

  test('Scenario 3: Phone-only creator -> cinematic prompt / no-GPU workflow (<2 min)', async ({ page, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__copiedPrompt');
    await page.setViewportSize({ width: 360, height: 800 });

    const startMs = Date.now();
    await page.goto('/freebies/catalog/');
    await assertNoHorizontalOverflow(page);

    const deviceSelect = page.locator('main select[name="device"], main select[id*="device" i]').first();
    const phoneCheckbox = page.getByLabel(/phone|no[- ]gpu|mobile/i).first();
    if ((await phoneCheckbox.count()) > 0 && (await phoneCheckbox.isVisible())) {
      await phoneCheckbox.check();
    } else if ((await deviceSelect.count()) > 0 && (await deviceSelect.isVisible())) {
      const optValue = await deviceSelect.locator('option').evaluateAll((opts) => {
        const match = opts.find((o) => /phone|no[- ]gpu|mobile/i.test(`${o.value} ${o.textContent || ''}`));
        return match ? match.getAttribute('value') : null;
      });
      expect(optValue).toBeTruthy();
      await deviceSelect.selectOption(optValue);
    } else {
      await page.goto('/freebies/catalog/?device=phone');
    }
    expect(await page.locator('main a[href*="/freebies/r/"]').count()).toBeGreaterThan(0);

    // Open AI Lab cinematic shot-list / prompt composer and generate locally with zero LLM API
    const externalCalls = [];
    page.on('request', (req) => {
      if (!req.url().startsWith(BASE_URL) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        externalCalls.push(req.url());
      }
    });

    await page.goto('/freebies/lab/');
    const labPaths = (await discoverLabToolLinks(page)).map(toPath).filter(Boolean);
    const shotTool = labPaths.find((p) => /shot|cinematic|prompt/i.test(p)) || labPaths[0];
    expect(shotTool).toBeTruthy();
    await page.goto(shotTool);
    await assertNoHorizontalOverflow(page);

    await page.getByRole('button', { name: /sample|example|load|preset/i }).first().click();
    const runBtn = page.getByRole('button', { name: /run|generate|build|compose/i }).first();
    if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
      await runBtn.click();
    }
    const copyBtn = page.getByRole('button', { name: /copy/i }).first();
    await copyBtn.click();
    await expect(page.locator('[aria-live], [role="status"]').filter({ hasText: /copied/i }).first()).toBeVisible();
    expect(await page.evaluate(() => (window.__copiedPrompt || '').length)).toBeGreaterThan(0);

    expect(externalCalls).toEqual([]);
    expect(Date.now() - startMs).toBeLessThan(120_000);
    await checkErrors();
  });

  test('Scenario 4: Developer / expert -> repo + license + hardware without detours', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    const repoResource = resources.find((r) => r.resource_type === 'repo' || /github\.com/i.test(r.canonical_url));
    expect(repoResource).toBeTruthy();

    await page.goto('/freebies/build/');
    await assertSingleH1AndMainLandmark(page);

    const directRepoLink = page.locator(`main a[href*="/freebies/r/${repoResource.slug}"]`).first();
    if ((await directRepoLink.count()) > 0 && (await directRepoLink.isVisible())) {
      await directRepoLink.click();
    } else {
      const anyDetail = page.locator('main a[href*="/freebies/r/"]').first();
      if ((await anyDetail.count()) > 0 && (await anyDetail.isVisible())) {
        await anyDetail.click();
      } else {
        const exploreMore = page.locator('main a[href*="/freebies/catalog"]').first();
        await expect(exploreMore).toBeVisible();
        await exploreMore.click();
        await page.locator('main a[href*="/freebies/r/"]').first().click();
      }
    }

    await expect(page).toHaveURL(/\/freebies\/r\//);
    const text = await page.locator('main').innerText();
    expect(text).toMatch(/license/i);
    expect(text).toMatch(/code|weights|content/i);
    expect(text).toMatch(/hardware|gpu|os|setup|requirements/i);
    expect(text).toMatch(/discovered|source[-_ ]verified|editorially[-_ ]curated|hands[-_ ]on[-_ ]tested/i);
    expect(text).not.toMatch(/★\s*4\.\d|user rating/i);

    await checkErrors();
  });

  test('Scenario 5: Filipino VA Starter Path -> verified VA Freelance Hub (https://remotejobs-ph.pages.dev)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto('/freebies/earn/');
    await assertSingleH1AndMainLandmark(page);

    const vafhLink = page.locator('main a[href*="remotejobs-ph.pages.dev"]').first();
    await expect(vafhLink).toBeVisible();
    const vafhRel = (await vafhLink.getAttribute('rel')) || '';
    expect(vafhRel).toContain('noopener');
    expect(vafhRel).toContain('noreferrer');

    const starterKitLink = page.locator('main a[href*="/freebies/kits/"]').filter({ hasText: /filipino|va|starter/i }).first();
    await expect(starterKitLink).toBeVisible();
    await starterKitLink.click();
    await expect(page).toHaveURL(/\/freebies\/kits\//);

    await assertSingleH1AndMainLandmark(page);
    const kitText = await page.locator('main').innerText();
    expect(kitText).toMatch(/phone|no[- ]gpu/i);
    expect(kitText).toMatch(/remotejobs-ph\.pages\.dev|VA Freelance Hub/i);
    expect(kitText).not.toMatch(/guaranteed income|guaranteed job|earn \$\d+,000\/month/i);
    // Verify no imported job listings from VAFH
    expect(kitText).not.toMatch(/apply now\s*\$\d+\/(?:hr|hour)|full-time\s+job\s+posting/i);

    const kitVafh = page.locator('main a[href*="remotejobs-ph.pages.dev"]').first();
    await expect(kitVafh).toBeVisible();
    const kitVafhRel = (await kitVafh.getAttribute('rel')) || '';
    expect(kitVafhRel).toContain('noopener');
    expect(kitVafhRel).toContain('noreferrer');

    const stages = page.locator('main section');
    const stageCount = await stages.count();
    expect(stageCount).toBeGreaterThan(0);
    let totalStageCards = 0;
    for (let i = 0; i < stageCount; i++) {
      const stageItems = stages.nth(i).locator('article, [data-recommendation], li:has(a[href*="/freebies/r/"])');
      const count = await stageItems.count();
      if (count > 0) {
        totalStageCards += count;
        expect(count).toBeLessThanOrEqual(3);
      }
    }
    expect(totalStageCards).toBeGreaterThan(0);

    await checkErrors();
  });

  test('Scenario 6: Free community vs. account/paid-upsell comparison + free_trial excluded by default', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const resources = extractResources(await fetchCatalogIndex(request));
    expect(resources.some((r) => r.access?.class === 'paid_only')).toBe(false);

    await page.goto('/freebies/connect/');
    await assertSingleH1AndMainLandmark(page);
    const connectText = await page.locator('main').innerText();
    expect(connectText).toMatch(/free|account|registration|upsell|paid/i);

    await page.goto('/freebies/catalog/');
    const defaultCards = page.locator('main article, main [data-resource-card]');
    expect(await defaultCards.count()).toBeGreaterThan(0);
    const trialBadges = defaultCards.locator('[class*="badge" i], [class*="pill" i], [data-access]')
      .filter({ hasText: /\bfree[- ]trial\b/i });
    await expect(trialBadges).toHaveCount(0);

    const trialToggle = page.getByRole('checkbox', { name: /trial|include trials/i }).first();
    await expect(trialToggle).toBeVisible();
    expect(await trialToggle.isChecked()).toBe(false);
    await trialToggle.check();
    expect(await trialToggle.isChecked()).toBe(true);

    await checkErrors();
  });

  test('Scenario 7: Founder / educator shares kit in <=2 interactions + recipient opens without wall', async ({ page, browser, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__kitShared');

    await page.goto('/freebies/collections/');
    const kitLink = page.locator('main a[href*="/freebies/kits/"]').first();
    const kitHref = await kitLink.getAttribute('href');
    await kitLink.click();
    await expect(page).toHaveURL(/\/freebies\/kits\//);

    await page.getByRole('button', { name: /share|copy link/i }).first().click();
    const copyOption = page.getByRole('button', { name: /copy link|copy url/i }).first();
    if ((await copyOption.count()) > 0 && (await copyOption.isVisible())) {
      await copyOption.click();
    }

    await expect(page.locator('[aria-live], [role="status"]').filter({ hasText: /copied|link/i }).first()).toBeVisible();
    const shared = await page.evaluate(() => window.__kitShared);
    expect(shared).toContain(kitHref);

    const recipientCtx = await browser.newContext({ baseURL: BASE_URL });
    const recipientPage = await recipientCtx.newPage();
    try {
      const res = await recipientPage.goto(kitHref);
      expect(res?.status()).toBe(200);
      await assertSingleH1AndMainLandmark(recipientPage);
      await expect(recipientPage.getByText(/sign in|log in|create account/i)).toHaveCount(0);
    } finally {
      await recipientCtx.close();
    }

    await checkErrors();
  });

  test('Scenario 8: Returning visitor -> real localStorage diff + preserved scroll/filters', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const baseVersion = await fetchVersionJson(request);

    await page.clock.install();
    let bumped = false;
    let bumpedServed = false;
    await page.route('**/freebies/data/version.json**', async (route) => {
      if (bumped) bumpedServed = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...baseVersion,
          catalog_version: bumped ? baseVersion.catalog_version + 1 : baseVersion.catalog_version,
        }),
      });
    });

    await page.goto('/freebies/');
    await page.goto('/freebies/catalog/?q=ai');
    const search = page.locator('main input[type="search"], main input[name="q"]').first();
    await search.focus();
    await page.evaluate(() => window.scrollTo(0, 300));
    const canScroll = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight);
    const scrollY = await page.evaluate(() => window.scrollY);
    if (canScroll) {
      expect(scrollY).toBeGreaterThan(0);
    }

    bumped = true;
    await page.clock.fastForward(130_000);
    await expect.poll(async () => {
      if (!bumpedServed) await page.clock.fastForward(1000);
      return bumpedServed;
    }, { timeout: 8000 }).toBe(true);

    await expect(page.getByText(/new discoveries available/i).first()).toBeVisible();
    await expect(search).toHaveValue('ai');
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);

    await page.goto('/freebies/');
    await expect(page.locator('main').getByText(/since your last visit|what changed|new since/i).first()).toBeVisible();

    await checkErrors();
  });

  test('Scenario 9: Recruiter / hiring manager journey (v8-T)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    // Ordinary visitor on /freebies/ sees zero resume pitch or Hire Me CTA across all regions
    await page.goto('/freebies/');
    const headerText = (await page.locator('header').textContent()) || '';
    const mainHomeText = await page.locator('main').innerText();
    const footerText = (await page.locator('footer').textContent()) || '';
    const metaDesc = (await page.locator('meta[name="description"]').getAttribute('content')) || '';
    const clutterRe = /\bhire me\b|recruiting dashboard|open to work|years of experience/i;
    expect(headerText).not.toMatch(clutterRe);
    expect(mainHomeText).not.toMatch(clutterRe);
    expect(footerText).not.toMatch(clutterRe);
    expect(metaDesc).not.toMatch(clutterRe);

    // Hiring manager follows byline / about / work to case study
    await page.locator('a[href*="/freebies/about"]:visible').first().click();
    await page.locator('main a[href*="/work/ai-freebies-river"]').first().click();
    await expect(page).toHaveURL(/\/work\/ai-freebies-river\/?/);

    const caseText = await page.locator('main').innerText();
    expect(caseText).toMatch(/problem/i);
    expect(caseText).toMatch(/forward deployed|\bfde\b/i);
    expect(caseText).toMatch(/knowledge management/i);
    expect(caseText).toMatch(/process improvement/i);
    expect(caseText).toMatch(/automation|technical writing|product/i);
    expect(caseText).toMatch(/not demonstrated/i);
    expect(caseText).toMatch(/owner|self[- ]directed/i);
    expect(caseText).toMatch(/agent[- ]assisted/i);

    const inquiryBtn = page.locator('.open-inquiry-btn:visible').first();
    await expect(inquiryBtn).toBeVisible();
    await inquiryBtn.click();
    await expect(page.locator('#inquiry-dialog')).toBeVisible();

    await checkErrors();
  });

  test('Scenario 10: Outage / stale LKG catalog, empty search recovery, slow network, withdrawn state & hero art fallback', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, { ignore: ERROR_IGNORE_PATTERNS });
    const baseVersion = await fetchVersionJson(request);
    const catalogData = await fetchCatalogIndex(request);

    // 1. Stale/outage version.json + slow throttled network still leaves LKG catalog usable
    await page.route('**/freebies/data/version.json**', async (route) => {
      await new Promise((r) => setTimeout(r, 200));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...baseVersion, pipeline_status: 'stale' }),
      });
    });

    await page.goto('/freebies/catalog/');
    await expect(
      page.locator('[role="status"], [aria-live], .status-banner, [data-pipeline-status]').filter({ hasText: /stale/i }).first()
    ).toBeVisible();
    expect(await page.locator('main a[href*="/freebies/r/"]').count()).toBeGreaterThan(0);

    // 2. Empty search recovery (tight regex without broad "try")
    const search = page.locator('main input[type="search"], main input[name="q"]').first();
    await search.fill('nonexistent-resource-zzz-999');
    await search.press('Enter');
    await expect(page.locator('main').getByText(/no results|no matching|0 results|nothing matched/i).first()).toBeVisible();

    // 3. Withdrawn / unavailable resource tombstone state (or graceful unavailable fallback)
    if (catalogData.unavailable && catalogData.unavailable.length > 0) {
      await page.goto(`/freebies/r/${catalogData.unavailable[0].slug}/`);
      const robots = (await page.locator('meta[name="robots"]').getAttribute('content')) || '';
      expect(robots).toMatch(/noindex/i);
      const unavailableText = await page.locator('main').innerText();
      expect(unavailableText).toMatch(/unavailable|withdrawn|expired/i);
    } else {
      const missingRes = await page.goto('/freebies/r/nonexistent-withdrawn-check/');
      expect([200, 404]).toContain(missingRes?.status());
      await assertSingleH1AndMainLandmark(page);
    }

    // 4. Hero art failure fallback keeps headline, search, and journeys readable/functional
    await page.route('**/*.{webp,png,avif,jpg,svg}', async (route) => {
      await route.abort();
    });
    await page.goto('/freebies/');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.locator('main input[type="search"], main input[name="q"]').first()).toBeVisible();
    expect((await discoverJourneyLinks(page)).length).toBeGreaterThanOrEqual(5);

    await checkErrors();
  });

  test('Scenario 11: VA builds an automation plan (v3 journey 3)', async ({ page, context }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await installClipboardSpy(page, context, '__vaCopied');

    const externalCalls = [];
    page.on('request', (req) => {
      if (!req.url().startsWith(BASE_URL) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        externalCalls.push(req.url());
      }
    });

    await page.goto('/freebies/earn/');
    await assertSingleH1AndMainLandmark(page);
    await expect(page.locator('main a[href*="remotejobs-ph.pages.dev"]').first()).toBeVisible();

    const sections = page.locator('main section');
    for (let i = 0; i < (await sections.count()); i++) {
      const cards = sections.nth(i).locator('article, [data-recommendation], li:has(a[href*="/freebies/r/"])');
      if ((await cards.count()) > 0) {
        expect(await cards.count()).toBeLessThanOrEqual(3);
      }
    }

    await page.goto('/freebies/lab/');
    const labPaths = (await discoverLabToolLinks(page)).map(toPath).filter(Boolean);
    const promptTool = labPaths.find((p) => /prompt|builder/i.test(p)) || labPaths[0];
    expect(promptTool).toBeTruthy();

    await page.goto(promptTool);
    await page.getByRole('button', { name: /sample|example|load|preset/i }).first().click();
    const runBtn = page.getByRole('button', { name: /run|generate|build/i }).first();
    if ((await runBtn.count()) > 0 && (await runBtn.isVisible())) {
      await runBtn.click();
    }
    await page.getByRole('button', { name: /copy/i }).first().click();
    await expect(page.locator('[aria-live], [role="status"]').filter({ hasText: /copied/i }).first()).toBeVisible();
    expect(await page.evaluate(() => (window.__vaCopied || '').length)).toBeGreaterThan(0);

    expect(externalCalls).toEqual([]);
    await checkErrors();
  });

  test('Scenario 12: Business owner / founder finds a free stack (v3 journey 4)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    await page.goto('/freebies/');
    await page.goto('/freebies/lab/');
    const labPaths = (await discoverLabToolLinks(page)).map(toPath).filter(Boolean);
    const matcherPath = labPaths.find((p) => /stack|matcher/i.test(p));
    expect(matcherPath).toBeTruthy();

    await page.goto(matcherPath);
    const selects = page.locator('main select');
    expect(await selects.count()).toBeGreaterThan(0);
    await selects.first().selectOption({ index: 1 });

    const detailLink = page.locator('main a[href*="/freebies/r/"]').first();
    await expect(detailLink).toBeVisible();
    const resourceHref = await detailLink.getAttribute('href');
    await detailLink.click();
    await expect(page).toHaveURL(/\/freebies\/r\//);

    const detailText = await page.locator('main').innerText();
    expect(detailText).toMatch(/free|open source|tier|limit|license/i);

    const saveBtn = page.getByRole('button', { name: /save|bookmark/i }).first();
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();

    await page.goto('/freebies/saved/');
    await expect(page.locator(`main a[href="${resourceHref}"]`).first()).toBeVisible();
    await expect(page.getByText(/sign in|create account/i)).toHaveCount(0);

    await checkErrors();
  });
});
