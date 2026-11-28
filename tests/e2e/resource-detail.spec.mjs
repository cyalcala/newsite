import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  VIEWPORT_DIMENSIONS,
  fetchCatalogIndex,
  assertNoHorizontalOverflow,
  assertMinimumTapTargets,
  assertSingleH1AndMainLandmark,
  runAxeScan,
  assertNoConsoleOrPageErrors,
  assertNoForbiddenMockupArtifacts,
} from './helpers/opaque.mjs';

test.describe('Resource Detail — Tier 1 (Happy Path)', () => {
  test('F28, F29: Resource detail page renders Glance, Explore, and Deep Dive levels with single H1 and main#main', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const sample = catalog.resources[0];
    const res = await page.goto(`${BASE_URL}/freebies/r/${sample.slug}/`, {
      waitUntil: 'domcontentloaded',
    });
    expect(res?.status()).toBe(200);

    await assertSingleH1AndMainLandmark(page);
    await assertNoForbiddenMockupArtifacts(page);

    const main = page.locator('main#main');
    await expect(main.locator('h1')).toContainText(sample.title);

    const bodyText = await main.innerText();
    // Glance: contributor & access status
    if (sample.contributor?.name) {
      expect(bodyText).toContain(sample.contributor.name);
    }
    // Explore & Deep dive: requirements, license, verification, source
    expect(bodyText).toMatch(/access|free|open source|tier|limit/i);
    expect(bodyText).toMatch(/license|spdx|unknown/i);
    expect(bodyText).toMatch(/verif|curated|discovered|tested/i);

    checkErrors();
  });

  test('F28, S2: Primary original-source CTA links safely with http/https scheme and rel="noopener noreferrer"', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const sample = catalog.resources[0];
    await page.goto(`${BASE_URL}/freebies/r/${sample.slug}/`, {
      waitUntil: 'domcontentloaded',
    });

    const originalLink = page.locator(`main#main a[href="${sample.canonical_url}"]`).first();
    await expect(originalLink, 'Detail page must provide direct link to canonical original source').toBeVisible();
    expect(sample.canonical_url).toMatch(/^https?:\/\//i);

    const target = await originalLink.getAttribute('target');
    const rel = (await originalLink.getAttribute('rel')) || '';
    if (target === '_blank') {
      expect(rel).toContain('noopener');
      expect(rel).toContain('noreferrer');
    }

    checkErrors();
  });

  test('F30: Verification level labels distinguish automated/discovered from editorially curated and hands-on tested', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const discovered = catalog.resources.find(
      (r) => (r.verification?.level || r.verification_level) === 'discovered'
    );
    const curatedOrTested = catalog.resources.find((r) => {
      const lvl = r.verification?.level || r.verification_level;
      return lvl === 'editorially_curated' || lvl === 'hands_on_tested' || lvl === 'source_verified';
    });

    expect(
      Boolean(discovered || curatedOrTested),
      'Catalog resources must carry a recognized verification.level'
    ).toBe(true);

    const extractVerificationStatus = async () => {
      return page.locator('main#main').evaluate((main) => {
        const direct = main.querySelector(
          '[data-verification], [data-verification-level], .verification-badge, .verification-status'
        );
        if (direct && (direct.textContent || '').trim()) {
          return (direct.textContent || '').trim();
        }
        for (const label of main.querySelectorAll('dt, th, [class*="label"]')) {
          if (/verification/i.test(label.textContent || '')) {
            const val = label.nextElementSibling;
            if (val && (val.textContent || '').trim()) {
              return (val.textContent || '').trim();
            }
          }
        }
        return '';
      });
    };

    if (discovered) {
      await page.goto(`${BASE_URL}/freebies/r/${discovered.slug}/`, { waitUntil: 'domcontentloaded' });
      const statusText = await extractVerificationStatus();
      expect(statusText, 'Discovered resource must expose its verification status field').toMatch(/discovered/i);
      expect(statusText).not.toMatch(/hands[- ]on tested/i);
    }

    if (curatedOrTested) {
      await page.goto(`${BASE_URL}/freebies/r/${curatedOrTested.slug}/`, { waitUntil: 'domcontentloaded' });
      const statusText = await extractVerificationStatus();
      expect(statusText, 'Verified/curated resource must expose its verification status field').toMatch(
        /source[- ]verified|editorially curated|hands[- ]on tested/i
      );
    }

    checkErrors();
  });

  test('C2, F28: GitHub stars (when present) are explicitly labelled as GitHub stars, never as a user star rating', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const ghResource = catalog.resources.find(
      (r) => typeof r.github_stars === 'number'
    );
    expect(ghResource, 'Catalog should include at least one GitHub repo with GitHub stars').toBeTruthy();

    await page.goto(`${BASE_URL}/freebies/r/${ghResource.slug}/`, { waitUntil: 'domcontentloaded' });
    await assertNoForbiddenMockupArtifacts(page);
    const mainText = await page.locator('main#main').innerText();
    expect(mainText).toMatch(/github\s+stars?/i);

    checkErrors();
  });

  test('C2, C4, F29: Missing/null license or requirement fields render honestly as "unknown" and never fabricate Open Source', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const nullFieldResource = catalog.resources.find(
      (r) =>
        r.license?.spdx === null ||
        !r.license?.code ||
        r.requirements?.hardware === null ||
        r.metrics === null
    );
    expect(
      nullFieldResource,
      'Catalog must include at least one resource with null/missing license, requirements.hardware, or metrics to verify honest unknown rendering'
    ).toBeTruthy();

    await page.goto(`${BASE_URL}/freebies/r/${nullFieldResource.slug}/`, { waitUntil: 'domcontentloaded' });

    const text = await page.locator('main#main').innerText();
    expect(text).toMatch(/\bunknown\b/i);

    const hasMissingLicense = nullFieldResource.license?.spdx === null && !nullFieldResource.license?.code;
    if (hasMissingLicense && nullFieldResource.access?.class !== 'osi_open_source') {
      expect(text).not.toMatch(/\bOSI Open Source\b|\bOSI[- ]approved Open Source\b|\bOpen Source\b/i);
    }

    checkErrors();
  });
});

test.describe('Resource Detail — Tier 2 (Boundary / Negative / Error / Mobile)', () => {
  test('F31, F34: Zero expired/paid_only in active catalog; withdrawn/unavailable entries show honest state, noindex, and sitemap exclusion', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page, { expected404: ["/freebies/r/withdrawn-unavailable-probe/"] });
    const catalog = await fetchCatalogIndex(request);

    const invalidActive = catalog.resources.filter((r) => {
      const cls = r.access?.class || r.access_class || '';
      return cls === 'expired' || cls === 'paid_only' || r.status === 'withdrawn' || r.status === 'expired';
    });
    expect(invalidActive, 'Active catalog.json must contain zero expired or paid_only entries').toEqual([]);

    const sitemapRes = await request.get(`${BASE_URL}/sitemap.xml`);
    expect(sitemapRes.ok()).toBe(true);
    const sitemapText = await sitemapRes.text();

    const unavailableList = Array.isArray(catalog.unavailable) ? catalog.unavailable : [];
    for (const withdrawn of unavailableList) {
      expect(sitemapText, 'Withdrawn/expired slug must be excluded from sitemap.xml').not.toContain(
        `/freebies/r/${withdrawn.slug}/`
      );

      await page.goto(`${BASE_URL}/freebies/r/${withdrawn.slug}/`, {
        waitUntil: 'domcontentloaded',
      });
      await assertSingleH1AndMainLandmark(page);
      await expect(page.locator('main#main')).toContainText(/unavailable|withdrawn|expired|no longer/i);

      const robotsContent = await page.locator('meta[name="robots"]').getAttribute('content');
      expect(robotsContent || '').toMatch(/noindex/i);
    }

    // Also verify synthetic withdrawn/unavailable probe slug
    const probePath = '/freebies/r/withdrawn-unavailable-probe/';
    expect(sitemapText, 'Synthetic unavailable probe must be excluded from sitemap.xml').not.toContain(probePath);
    const probeRes = await page.goto(`${BASE_URL}${probePath}`, {
      waitUntil: 'domcontentloaded',
    });
    expect([200, 404, 410]).toContain(probeRes?.status());
    await expect(page.locator('main#main')).toContainText(/404|not found|unavailable|withdrawn|expired|no longer/i);

    checkErrors();
  });

  test('C2, S2: Registration/account/cost/upsell disclosures appear upfront and no dangerous URL schemes exist on detail links', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const gatedResource = catalog.resources.find(
      (r) =>
        r.access?.registration_required ||
        r.access?.account_required ||
        r.access?.cost_notes ||
        r.access?.upsell
    );

    const target = gatedResource || catalog.resources[0];
    await page.goto(`${BASE_URL}/freebies/r/${target.slug}/`, {
      waitUntil: 'domcontentloaded',
    });

    const mainText = await page.locator('main#main').innerText();
    if (target.access?.registration_required || target.access?.account_required) {
      expect(mainText).toMatch(/account|registration|sign[- ]?up|login/i);
    } else if (target.access?.cost_notes || target.access?.upsell) {
      expect(mainText).toMatch(/cost|paid|tier|limit|upgrade|upsell|free/i);
    } else {
      // Explicit free-access terms/conditions/cost-notes field visible at Glance/Explore level
      expect(mainText).toMatch(/access|free|terms|limits|cost|no account|registration/i);
    }

    const hrefs = await page.locator('a[href]').evaluateAll((els) =>
      els.map((a) => a.getAttribute('href') || '')
    );
    for (const href of hrefs) {
      expect(href).not.toMatch(/^\s*(javascript|vbscript|data):/i);
    }

    checkErrors();
  });

  test('F9, F29: Mobile detail view (320px and 390px) has zero horizontal overflow and >=24px tap targets', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    const slug = catalog.resources[0].slug;
    for (const vp of [320, 390]) {
      await page.setViewportSize(VIEWPORT_DIMENSIONS[vp]);
      await page.goto(`${BASE_URL}/freebies/r/${slug}/`, { waitUntil: 'domcontentloaded' });
      await assertNoHorizontalOverflow(page);
      await assertMinimumTapTargets(page, 'main#main a[href], main#main button', 24);
    }

    checkErrors();
  });

  test('Q15, F29: Axe WCAG 2.2 AA scan passes with 0 critical/serious violations on resource detail page', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    await page.goto(`${BASE_URL}/freebies/r/${catalog.resources[0].slug}/`, {
      waitUntil: 'domcontentloaded',
    });
    await runAxeScan(page);
    checkErrors();
  });

  test('C4, F28: Detail pages across multiple resource types never render literal "undefined", "NaN", or "[object Object]"', async ({ page, request }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);
    const catalog = await fetchCatalogIndex(request);
    expect(catalog.resources.length, 'Catalog must be populated').toBeGreaterThan(0);

    for (const resource of catalog.resources.slice(0, 3)) {
      await page.goto(`${BASE_URL}/freebies/r/${resource.slug}/`, {
        waitUntil: 'domcontentloaded',
      });
      const text = await page.locator('main#main').innerText();
      expect(text).not.toMatch(/\bundefined\b|\[object Object\]|\bNaN\b/);
    }

    checkErrors();
  });
});
