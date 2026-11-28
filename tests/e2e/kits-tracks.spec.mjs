import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  VIEWPORT_DIMENSIONS,
  fetchCatalogIndex,
  discoverCollectionSlugs,
  discoverTrackSlugs,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

function findUnnegatedGuaranteeClaims(text) {
  const guaranteeRe =
    /guaranteed income|get hired guaranteed|100% job placement|guaranteed placement|guarantees?\s+(?:a\s+|an\s+|your\s+)?(?:job|income|placement|clients?)|guarantee(?:d)? (?:a )?job|earn \$\d+ guaranteed/gi;
  const negationRe =
    /\b(?:no|not|never|nor|zero|without|cannot|can't|won't|don't|doesn't|does not|do not)\b/i;
  const trailingNegationRe = /\b(?:is never promised|not guaranteed)\b/i;

  const violations = [];
  const clauses = String(text || '').split(/[.!?;:\n]+/);
  for (const clause of clauses) {
    for (const match of clause.matchAll(guaranteeRe)) {
      const beforeMatch = clause.slice(0, match.index);
      const afterMatch = clause.slice(match.index + match[0].length);
      if (!negationRe.test(beforeMatch) && !trailingNegationRe.test(afterMatch)) {
        violations.push(match[0]);
      }
    }
  }
  return violations;
}

test.describe('Kits & Tracks — Tier 1 (Happy Path)', () => {
  test('C5, C7: /freebies/collections/ exposes 6 outcome kits and 3 learning tracks', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const res = await page.goto(`${BASE_URL}/freebies/collections/`, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);

    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    const kitSlugs = await discoverCollectionSlugs(page);
    const trackSlugs = await discoverTrackSlugs(page);

    expect(kitSlugs.length, `Expected 6 outcome kits, found ${kitSlugs.length}: ${kitSlugs.join(', ')}`).toBe(6);
    expect(trackSlugs.length, `Expected 3 learning tracks, found ${trackSlugs.length}: ${trackSlugs.join(', ')}`).toBe(3);

    checkErrors();
  });

  test('C6: Kit #6 Filipino Starter Path covers stages -> communities -> VAFH with phone/no-GPU options and zero income guarantees', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const kitSlugs = await discoverCollectionSlugs(page);
    const filipinoSlug = kitSlugs.find((s) => /filipino|starter-path|va/i.test(s));
    expect(filipinoSlug, 'Filipino Starter Path kit must exist among the 6 outcome kits').toBeTruthy();

    const res = await page.goto(`${BASE_URL}/freebies/kits/${filipinoSlug}/`, {
      waitUntil: 'domcontentloaded',
    });
    expect(res?.status()).toBe(200);
    await assertSingleH1AndMainLandmark(page);

    const main = page.locator('main#main');
    const text = await main.innerText();
    expect(text).toMatch(/VA|virtual assistant|freelanc/i);
    expect(text).toMatch(/phone|no[- ]gpu/i);
    expect(text).toMatch(/portfolio|sample/i);

    // Must link directly to verified VA Freelance Hub
    await expect(main.locator('a[href^="https://remotejobs-ph.pages.dev"]').first()).toBeVisible();

    // Never guarantee income, job placement, or employment
    expect(
      findUnnegatedGuaranteeClaims(text),
      'Filipino Starter Path kit must not make unnegated income or job-placement guarantees'
    ).toEqual([]);

    checkErrors();
  });

  test('C7, F15: All 3 learning tracks render progressive lessons, prerequisites, project, official sources, limitations, and next actions', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const trackSlugs = await discoverTrackSlugs(page);
    expect(trackSlugs.length).toBe(3);

    for (const slug of trackSlugs) {
      const res = await page.goto(`${BASE_URL}/freebies/tracks/${slug}/`, {
        waitUntil: 'domcontentloaded',
      });
      expect(res?.status(), `Track ${slug} must return 200`).toBe(200);
      await assertSingleH1AndMainLandmark(page);
      await assertNoForbiddenMockupArtifacts(page);

      const text = await page.locator('main#main').innerText();
      expect(text).toMatch(/prerequisite|before you start|level/i);
      expect(text).toMatch(/lesson|module|step|stage/i);
      expect(text).toMatch(/limitation|caveat|note|cost|hardware|account|prereq|not guaranteed/i);
      expect(text).toMatch(/project|next/i);

      const externalLinks = page.locator('main#main a[href^="http"]');
      const extCount = await externalLinks.count();
      expect(extCount, `Track ${slug} must include official source external links`).toBeGreaterThan(0);
      for (let i = 0; i < extCount; i += 1) {
        const rel = (await externalLinks.nth(i).getAttribute('rel')) || '';
        expect(rel, `Track ${slug} external link must include rel="noopener"`).toContain('noopener');
      }
    }

    checkErrors();
  });

  test('C5, C8, F15: Outcome kits provide copyable prompts with placeholders and accessible copy confirmation', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const kitSlugs = await discoverCollectionSlugs(page);
    expect(kitSlugs.length).toBe(6);

    await page.goto(`${BASE_URL}/freebies/kits/${kitSlugs[0]}/`, {
      waitUntil: 'domcontentloaded',
    });
    await assertSingleH1AndMainLandmark(page);

    const promptBlock = page.locator('main#main pre, main#main textarea, main#main [data-prompt]').first();
    await expect(promptBlock, 'Kit page must include at least one copyable prompt/template panel').toBeVisible();
    const promptText = await promptBlock.innerText();
    expect(promptText).toMatch(/\[[^\]]+\]|\{\{[^}]+\}\}|<[^>]+>/);

    const copyBtn = page
      .locator('main#main button')
      .filter({ hasText: /copy/i })
      .first();
    await expect(copyBtn).toBeVisible();
    const initialBtnText = await copyBtn.innerText();
    await copyBtn.click();

    // Verify accessible feedback specifically related to copying
    const copyStatus = page
      .locator('[role="status"], [aria-live]')
      .filter({ hasText: /copied|copy|manual|select/i })
      .first();
    const statusVisible = await copyStatus.isVisible().catch(() => false);
    const afterBtnText = await copyBtn.innerText();
    expect(
      statusVisible || (/copied|manual|select/i.test(afterBtnText) && afterBtnText !== initialBtnText),
      'Copy action must surface accessible copy confirmation via live region or button state'
    ).toBe(true);

    checkErrors();
  });

  test('C9: Representative starter outcomes (student, VA, creator, engineer, founder, educator, recruiter) are represented across kits/collections/start', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const chunks = [];

    for (const route of ['/freebies/collections/', '/freebies/start/', '/freebies/about/']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      chunks.push(await page.locator('main#main').innerText());
    }
    const kitSlugs = await discoverCollectionSlugs(page);
    for (const slug of kitSlugs) {
      await page.goto(`${BASE_URL}/freebies/kits/${slug}/`, { waitUntil: 'domcontentloaded' });
      chunks.push(await page.locator('main#main').innerText());
    }

    const combined = chunks.join('\n');
    expect(combined).toMatch(/student|beginner|learn/i);
    expect(combined).toMatch(/VA|virtual assistant|freelanc/i);
    expect(combined).toMatch(/creator|film|video/i);
    expect(combined).toMatch(/engineer|developer|repo|open source|local/i);
    expect(combined).toMatch(/founder|business|automation/i);
    expect(combined).toMatch(/educator|teacher|classroom|instructor|teaching/i);
    expect(combined).toMatch(/case[- ]study|working example|portfolio|recruiter|how this was built/i);

    checkErrors();
  });
});

test.describe('Kits & Tracks — Tier 2 (Boundary / Negative / Error / Mobile)', () => {
  test('C2, C5, P6: Eligibility parity — every /freebies/r/<slug>/ link inside kits and tracks exists as active in catalog.json', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const activeSlugs = new Set(catalog.resources.map((r) => r.slug));
    const unavailableSlugs = new Set((catalog.unavailable || []).map((u) => u.slug));

    const kitSlugs = await discoverCollectionSlugs(page);
    const trackSlugs = await discoverTrackSlugs(page);
    expect(kitSlugs.length, 'Expected discovered outcome kits').toBeGreaterThan(0);
    expect(trackSlugs.length, 'Expected discovered learning tracks').toBeGreaterThan(0);

    let totalResourceLinks = 0;
    for (const path of [
      ...kitSlugs.map((s) => `/freebies/kits/${s}/`),
      ...trackSlugs.map((s) => `/freebies/tracks/${s}/`),
    ]) {
      await page.goto(`${BASE_URL}${path}`, { waitUntil: 'domcontentloaded' });
      const resourceHrefs = await page
        .locator('main#main a[href*="/freebies/r/"]')
        .evaluateAll((els) => els.map((a) => a.getAttribute('href') || ''));

      totalResourceLinks += resourceHrefs.length;
      const pageText = await page.locator('main#main').innerText();

      for (const href of resourceHrefs) {
        const match = href.match(/\/freebies\/r\/([^/]+)\/?/);
        if (!match) continue;
        const slug = match[1];
        const isActive = activeSlugs.has(slug);
        const isUnavailableWithNote =
          unavailableSlugs.has(slug) && /unavailable|withdrawn|expired|no longer/i.test(pageText);
        expect(
          isActive || isUnavailableWithNote,
          `Kit/track ${path} links to unknown or undisclosed unavailable resource slug "${slug}"`
        ).toBe(true);
      }
    }

    expect(
      totalResourceLinks,
      'Kits and tracks must link to at least one /freebies/r/<slug>/ resource (never pass vacuously on 0 links)'
    ).toBeGreaterThan(0);

    checkErrors();
  });

  test('C8, F33: Clipboard API denial does not throw uncaught errors and presents a usable fallback', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: () => Promise.reject(new DOMException('Clipboard denied', 'NotAllowedError')),
        },
        configurable: true,
      });
    });

    const kitSlugs = await discoverCollectionSlugs(page);
    expect(kitSlugs.length, 'Expected discovered outcome kits').toBeGreaterThan(0);
    await page.goto(`${BASE_URL}/freebies/kits/${kitSlugs[0]}/`, {
      waitUntil: 'domcontentloaded',
    });

    const promptBlock = page.locator('main#main pre, main#main textarea, main#main [data-prompt]').first();
    await expect(promptBlock).toBeVisible();

    const copyBtn = page.locator('main#main button').filter({ hasText: /copy/i }).first();
    await expect(copyBtn).toBeVisible();
    const initialBtnText = await copyBtn.innerText();
    await copyBtn.click();

    // Verify concrete fallback/status outcome: live-region feedback, button label change, or selected prompt text
    const liveStatus = page
      .locator('[role="status"], [aria-live]')
      .filter({ hasText: /copied|copy|manual|select|ctrl|cmd|unavailable|fallback/i })
      .first();
    const hasLiveStatus = await liveStatus.isVisible().catch(() => false);
    const afterBtnText = await copyBtn.innerText();
    const hasBtnFeedback =
      afterBtnText !== initialBtnText && /copied|manual|select|ctrl|cmd|unavailable|fallback/i.test(afterBtnText);
    const hasSelectedText = await page.evaluate(() => (window.getSelection()?.toString() || '').trim().length > 0);

    expect(
      hasLiveStatus || hasBtnFeedback || hasSelectedText,
      'Clipboard denial fallback must surface accessible status/button feedback or select prompt text for manual copy'
    ).toBe(true);

    // Prompt panel remains intact and visible
    await expect(promptBlock).toBeVisible();
    expect((await promptBlock.innerText()).trim().length).toBeGreaterThan(10);

    checkErrors();
  });

  test('F9, C5, C7: Mobile viewports (320px and 390px) render collections, kit, and track without horizontal overflow', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const kitSlugs = await discoverCollectionSlugs(page);
    const trackSlugs = await discoverTrackSlugs(page);
    expect(kitSlugs.length, 'Expected discovered outcome kits').toBeGreaterThan(0);
    expect(trackSlugs.length, 'Expected discovered learning tracks').toBeGreaterThan(0);
    const routes = [
      '/freebies/collections/',
      `/freebies/kits/${kitSlugs[0]}/`,
      `/freebies/tracks/${trackSlugs[0]}/`,
    ];

    for (const vp of [320, 390]) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[vp]);
      for (const route of routes) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
        await assertNoHorizontalOverflow(page);
        await assertMinimumTapTargets(page, 'main#main a[href], main#main button', 24);
      }
    }

    checkErrors();
  });

  test('F31, C5: Non-existent kit and track slugs return HTTP 404 gracefully', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    const kitRes = await page.goto(`${BASE_URL}/freebies/kits/nonexistent-kit-e2e-404/`, {
      waitUntil: 'domcontentloaded',
    });
    expect(kitRes?.status()).toBe(404);

    const trackRes = await page.goto(`${BASE_URL}/freebies/tracks/nonexistent-track-e2e-404/`, {
      waitUntil: 'domcontentloaded',
    });
    expect(trackRes?.status()).toBe(404);

    checkErrors();
  });

  test('Q15, C5, C7: Axe WCAG 2.2 AA scan passes with 0 critical/serious violations on collections, kit, and track pages', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const kitSlugs = await discoverCollectionSlugs(page);
    const trackSlugs = await discoverTrackSlugs(page);
    expect(kitSlugs.length, 'Expected discovered outcome kits').toBeGreaterThan(0);
    expect(trackSlugs.length, 'Expected discovered learning tracks').toBeGreaterThan(0);

    for (const route of [
      '/freebies/collections/',
      `/freebies/kits/${kitSlugs[0]}/`,
      `/freebies/tracks/${trackSlugs[0]}/`,
    ]) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await runAxeScan(page);
    }

    checkErrors();
  });
});
