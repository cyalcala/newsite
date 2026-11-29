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

test.describe('M2-M4 Discovery, Accessibility, Filipino, Lite Mode & Agent Endpoints', () => {
  test('M2 effort, quick-wins, alternatives, and ranking pages pass axe, landmarks, and search', async ({ page }) => {
    test.setTimeout(60_000);
    const checkErrors = assertNoConsoleOrPageErrors(page);

    for (const route of [
      '/freebies/effort/',
      '/freebies/effort/instant/',
      '/freebies/quick-wins/',
      '/freebies/quick-wins/works-on-a-phone/',
      '/freebies/alternatives/',
      '/freebies/alternatives/adobe-photoshop/',
      '/freebies/ranking/',
    ]) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await assertSingleH1AndMainLandmark(page);
      await assertNoHorizontalOverflow(page);
      await assertMinimumTapTargets(page, '.river-btn, .river-subfooter-links a', 44);
      await runAxeScan(page);
      if (route !== '/freebies/ranking/') {
        await assertNoForbiddenMockupArtifacts(page);
      }
    }

    await page.goto(`${BASE_URL}/freebies/alternatives/`, { waitUntil: 'domcontentloaded' });
    const search = page.locator('[data-alt-search]');
    await search.fill('photoshop');
    await expect(page.locator('[data-alt-status]')).toContainText('1 of');
    await expect(page.locator('[data-alt-entry]:visible')).toHaveCount(1);

    checkErrors();
  });

  test('M3 Filipino guide, Lite mode toggle, and catalog accessibility filters work end-to-end', async ({ page }) => {
    const checkErrors = assertNoConsoleOrPageErrors(page);

    await page.goto(`${BASE_URL}/freebies/filipino/`, { waitUntil: 'domcontentloaded' });
    await assertSingleH1AndMainLandmark(page);
    await assertNoHorizontalOverflow(page);
    await assertMinimumTapTargets(page, '.river-btn, .river-subfooter-links a', 44);
    await runAxeScan(page);

    const liteBtn = page.locator('[data-river-lite-toggle]').first();
    await expect(liteBtn).toHaveAttribute('aria-pressed', 'false');
    await liteBtn.click();
    await expect(liteBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('body')).toHaveClass(/river-lite-mode/);

    await page.goto(`${BASE_URL}/freebies/catalog/`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toHaveClass(/river-lite-mode/);
    await page.locator('summary').filter({ hasText: 'Filters and sorting' }).click();
    await page.locator('#river-filter-no-account').check();
    await page.locator('#river-filter-commercial').check();
    await expect(page).toHaveURL(/no_account=1/);
    await expect(page).toHaveURL(/commercial=1/);
    await expect(page.locator('#river-catalog-count')).toContainText('verified resources');
    await assertNoHorizontalOverflow(page);
    await runAxeScan(page);

    checkErrors();
  });

  test('M4 llms.txt, agent-index.json, licensing.json, and /freebies/about/ links return valid data', async ({ request, page }) => {
    for (const ep of ['/llms.txt', '/freebies/llms.txt']) {
      const res = await request.get(`${BASE_URL}${ep}`);
      expect(res.ok(), `GET ${ep} failed`).toBe(true);
      const txt = await res.text();
      expect(txt).toContain('/freebies/data/agent-index.json');
      expect(txt).toContain('/freebies/data/licensing.json');
    }

    const idxRes = await request.get(`${BASE_URL}/freebies/data/agent-index.json`);
    expect(idxRes.ok()).toBe(true);
    const idx = await idxRes.json();
    expect(idx.active_count).toBeGreaterThanOrEqual(259);
    expect(idx.mcp_evaluation.hosted_server_deployed).toBe(false);

    const licRes = await request.get(`${BASE_URL}/freebies/data/licensing.json`);
    expect(licRes.ok()).toBe(true);
    const lic = await licRes.json();
    expect(lic.third_party_catalog_resources.relicensing_permitted).toBe(false);
    expect(lic.owned_original_materials.authorization_status).toBe('approved');

    await page.goto(`${BASE_URL}/freebies/about/`, { waitUntil: 'domcontentloaded' });
    await runAxeScan(page);
    await expect(page.locator('a[href="/freebies/llms.txt"]')).toBeVisible();
    await expect(page.locator('a[href="/freebies/data/licensing.json"]')).toBeVisible();
  });
});
