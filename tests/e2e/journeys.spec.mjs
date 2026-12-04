import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  VIEWPORT_DIMENSIONS,
  fetchCatalogIndex,
  discoverJourneyLinks,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

const EXPECTED_JOURNEYS = [
  '/freebies/learn/',
  '/freebies/create/',
  '/freebies/build/',
  '/freebies/earn/',
  '/freebies/connect/',
];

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

test.describe('Journeys — Tier 1 (Happy Path)', () => {
  test('F12: All 5 journey routes (Learn, Create, Build, Earn, Connect) load 200 with single H1, main#main, and clean console', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/`, { waitUntil: 'domcontentloaded' });

    const discovered = await discoverJourneyLinks(page);
    for (const expected of EXPECTED_JOURNEYS) {
      expect(discovered, `Missing journey link ${expected} on /freebies/`).toContain(expected);
    }

    for (const journeyPath of EXPECTED_JOURNEYS) {
      const res = await page.goto(`${BASE_URL}${journeyPath}`, { waitUntil: 'domcontentloaded' });
      expect(res?.status(), `${journeyPath} must return 200`).toBe(200);
      await assertSingleH1AndMainLandmark(page);
      await assertNoForbiddenMockupArtifacts(page);
    }

    checkErrors();
  });

  test('F12: Guided steps on journey pages cap default recommendations at <=3 with reasons and an Explore more link', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const journeyPath of EXPECTED_JOURNEYS) {
      await page.goto(`${BASE_URL}${journeyPath}`, { waitUntil: 'domcontentloaded' });

      const stepData = await page.locator('main#main').evaluate((main) => {
        const candidates = Array.from(main.querySelectorAll('[data-journey-step], section'));
        const explicit = candidates.filter((el) => el.hasAttribute('data-journey-step'));
        const steps = (explicit.length > 0 ? explicit : candidates).filter((el) => {
          if (explicit.length === 0 && el.querySelector('section')) {
            return false;
          }
          const links = Array.from(el.querySelectorAll('a[href*="/freebies/r/"], a[href^="http"]')).filter((a) => {
            const t = (a.textContent || '').trim();
            return !/^(explore more|view all|browse catalog|see all)/i.test(t);
          });
          return links.length > 0;
        });

        return steps.map((step, idx) => {
          const recLinks = Array.from(step.querySelectorAll('a[href*="/freebies/r/"], a[href^="http"]')).filter((a) => {
            const style = window.getComputedStyle(a);
            if (style.display === 'none' || style.visibility === 'hidden') return false;
            const t = (a.textContent || '').trim();
            return !/^(explore more|view all|browse catalog|see all)/i.test(t);
          });

          const items = [];
          const seenContainers = new Set();
          for (const a of recLinks) {
            const container =
              a.closest('li, article, [data-card], [data-rec], [data-resource], .card') ||
              a.parentElement ||
              a;
            if (seenContainers.has(container)) continue;
            seenContainers.add(container);

            const titleEl = a.querySelector('h2, h3, h4, strong, [class*="title"]') || a;
            const titleText = (titleEl.textContent || '').trim().replace(/\s+/g, ' ');
            const fullText = (container.textContent || '').trim().replace(/\s+/g, ' ');
            const extraLen = Math.max(0, fullText.length - titleText.length);
            items.push({ titleText, extraLen });
          }
          return { idx, itemCount: items.length, items };
        });
      });

      expect(stepData.length, `${journeyPath} must expose >0 guided step sections with recommendations`).toBeGreaterThan(0);
      for (const step of stepData) {
        expect(step.itemCount, `${journeyPath} step ${step.idx} must have >0 visible recommendations`).toBeGreaterThan(0);
        expect(step.itemCount, `${journeyPath} step ${step.idx} must present <=3 default recommendations`).toBeLessThanOrEqual(3);
        for (const item of step.items) {
          expect(
            item.extraLen,
            `${journeyPath} recommendation "${item.titleText}" must include a non-empty reason/description (>=10 chars beyond title)`
          ).toBeGreaterThanOrEqual(10);
        }
      }

      // Clear "Explore more" or catalog continuation link
      const exploreMore = page
        .locator('main#main a')
        .filter({ hasText: /explore more|view all|browse catalog|see all/i })
        .first();
      await expect(exploreMore, `${journeyPath} must provide an Explore more action`).toBeVisible();
    }

    checkErrors();
  });

  test('F13, C6: Earn journey links directly to verified VA Freelance Hub (https://remotejobs-ph.pages.dev) without importing job listings or income guarantees', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/earn/`, { waitUntil: 'domcontentloaded' });

    const vafhLinks = page.locator('a[href^="https://remotejobs-ph.pages.dev"]');
    const count = await vafhLinks.count();
    expect(count, 'Earn journey must link directly to https://remotejobs-ph.pages.dev').toBeGreaterThan(0);

    const firstVafh = vafhLinks.first();
    await expect(firstVafh).toBeVisible();
    const rel = (await firstVafh.getAttribute('rel')) || '';
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');

    // Ensure River does not scrape/embed job-board salary/listing feeds or make income/job-placement guarantees
    const bodyText = await page.locator('main#main').innerText();
    expect(bodyText).not.toMatch(/\$?\d+\/hr\s+apply now/i);
    expect(
      findUnnegatedGuaranteeClaims(bodyText),
      'Earn journey must not make unnegated income or job-placement guarantees'
    ).toEqual([]);

    checkErrors();
  });

  test('F46: Phone-only and no-GPU accessible options are discoverable from Create, Earn, and Start Here', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const route of ['/freebies/create/', '/freebies/earn/', '/freebies/start/']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      const text = await page.locator('main#main').innerText();
      expect(
        /phone[- ]only|no[- ]gpu|modest hardware|mobile[- ]friendly|browser[- ]only|low[- ]spec/i.test(text),
        `${route} should highlight phone-only / no-GPU / modest-hardware accessible options`
      ).toBe(true);
    }

    checkErrors();
  });

  test('F12: Resources tagged across multiple journeys resolve to a single canonical /freebies/r/<slug>/ URL', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated for facet checks').toBeGreaterThan(0);

    const multiJourneyResource = catalog.resources.find(
      (r) => Array.isArray(r.journeys) && r.journeys.length > 1 && r.slug
    );
    expect(
      multiJourneyResource,
      'Catalog should contain at least one resource spanning multiple journeys (overlapping facets)'
    ).toBeTruthy();

    const detailRes = await page.goto(`${BASE_URL}/freebies/r/${multiJourneyResource.slug}/`, {
      waitUntil: 'domcontentloaded',
    });
    expect(detailRes?.status()).toBe(200);
    await assertSingleH1AndMainLandmark(page);

    const canonicalHref = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonicalHref).toContain(`/freebies/r/${multiJourneyResource.slug}/`);

    checkErrors();
  });
});

test.describe('Journeys — Tier 2 (Boundary / Negative / Error / Mobile)', () => {
  test('F9, F12: Mobile viewports (320px and 390px) render journey pages without horizontal overflow and with >=24px tap targets', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const vp of [320, 390]) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[vp]);
      for (const route of ['/freebies/learn/', '/freebies/earn/', '/freebies/connect/']) {
        await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
        await assertNoHorizontalOverflow(page);
        await assertMinimumTapTargets(page, 'main#main a[href], main#main button', 24);
      }
    }

    checkErrors();
  });

  test('F12, C2: Connect journey discloses external account/registration terms and marks outbound links rel="noopener noreferrer"', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/connect/`, { waitUntil: 'domcontentloaded' });

    const externalLinks = await page
      .locator('main#main a[href^="http"]')
      .evaluateAll((els) =>
        els.map((a) => ({
          href: a.getAttribute('href') || '',
          target: a.getAttribute('target') || '',
          rel: a.getAttribute('rel') || '',
        }))
      );

    expect(externalLinks.length, 'Connect journey should link to verified external communities/events').toBeGreaterThan(0);
    for (const link of externalLinks) {
      expect(link.href).toMatch(/^https?:\/\//i);
      if (link.target === '_blank') {
        expect(link.rel).toContain('noopener');
        expect(link.rel).toContain('noreferrer');
      }
    }

    const mainText = await page.locator('main#main').innerText();
    expect(mainText).toMatch(/account|registration|sign[- ]?up|login|application[- ]gated|no account/i);

    checkErrors();
  });

  test('F13: Every VA Freelance Hub reference uses canonical HTTPS URL (never broken relative path)', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    await page.goto(`${BASE_URL}/freebies/earn/`, { waitUntil: 'domcontentloaded' });

    const vafhRefs = await page.locator('a[href*="remotejobs-ph"]').evaluateAll((els) =>
      els.map((a) => a.getAttribute('href'))
    );
    expect(vafhRefs.length).toBeGreaterThan(0);
    for (const href of vafhRefs) {
      expect(href).toMatch(/^https:\/\/remotejobs-ph\.pages\.dev\/?/);
    }

    checkErrors();
  });

  test('F12: Unknown journey path returns HTTP 404 cleanly', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, { expected404: ["/freebies/unknown-journey-xyz/"] });
    const res = await page.goto(`${BASE_URL}/freebies/unknown-journey-xyz/`, {
      waitUntil: 'domcontentloaded',
    });
    expect(res?.status()).toBe(404);
    checkErrors();
  });

  test('F12, Q15: Axe WCAG 2.2 AA scan passes with 0 critical/serious violations on Learn and Earn journeys', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const route of ['/freebies/learn/', '/freebies/earn/']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await runAxeScan(page);
    }

    checkErrors();
  });
});
