import { expect, test } from '@playwright/test';
import { assertNoHorizontalOverflow, runAxeScan } from './helpers/opaque.mjs';

const toolSlug = 'mcstumble-bulk-image-resizer';
const original = 'https://mcstumble.com/tools/bulk-image-resizer';

test('catalog puts the first original action in view and keeps optional filters accessible', async ({ page, context }) => {
  await context.route(original, route => route.fulfill({ body: 'Publisher destination' }));
  await page.goto('/freebies/catalog/?q=bulk+image+resizer');

  const filters = page.locator('.river-filter-disclosure');
  await expect(filters).not.toHaveAttribute('open', '');
  await expect(page.getByRole('combobox', { name: 'Journey' })).not.toBeVisible();
  const card = page.locator('#river-catalog-results article').first();
  await expect(card).toHaveAttribute('data-resource-slug', toolSlug);

  const launch = card.getByRole('link', { name: 'Open original' });
  await expect(launch).toHaveAttribute('href', original);
  await expect(launch).toBeInViewport({ ratio: 1 });
  await expect(card).toContainText('No account required');
  const [publisher] = await Promise.all([context.waitForEvent('page'), launch.click()]);
  await expect(publisher.locator('body')).toContainText('Publisher destination');
  await publisher.close();

  const disclosure = filters.locator('summary');
  await disclosure.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('checkbox', { name: 'No account' }).check();
  await expect(page).toHaveURL(/no_account=1/);
  await page.getByRole('button', { name: 'Show results' }).click();
  await expect(disclosure).toContainText('1 active');
  await expect(filters).not.toHaveAttribute('open', '');
  await expect(page.locator('#river-catalog-count')).toBeFocused();
  expect((await runAxeScan(page)).violations).toEqual([]);
  await assertNoHorizontalOverflow(page);

  await card.getByRole('link', { name: 'Details' }).click();
  await expect(page).toHaveURL(new RegExp('/freebies/r/' + toolSlug + '/$'));
  await expect(page.getByRole('link', { name: 'Open original' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: 'Access & eligibility upfront' })).toBeVisible();
  const back = page.getByRole('link', { name: /Back to catalog/ });
  await expect(back).toHaveAttribute('href', /q=bulk\+image\+resizer.*no_account=1/);
  expect((await runAxeScan(page)).violations).toEqual([]);
});

test('homepage cards offer a publisher link and keep their River detail links', async ({ page }) => {
  await page.goto('/freebies/');
  const first = page.locator('article.river-discovery-card').first();
  await expect(first.getByRole('link', { name: 'Open original' })).toHaveAttribute('href', /^https:\/\//);
  await expect(first.locator('h3 a')).toHaveAttribute('href', /^\/freebies\/r\//);
});
