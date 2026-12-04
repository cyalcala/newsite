import { test, expect } from '@playwright/test';
import { assertNoHorizontalOverflow, runAxeScan } from './helpers/opaque.mjs';

test('A visitor can find a practice file, open a skill and verify a download', async ({page, request}) => {
  await page.goto('/freebies/');
  await page.getByRole('link', {name:'Free tools & kits',exact:true}).click();
  await expect(page.getByRole('heading',{level:1})).toHaveText('What would you like to make?');
  const film = page.locator('summary').filter({hasText:'Filmmaking and video'});
  await film.click();
  await expect(page.getByText('Film 12 seconds on a phone.',{exact:false})).toBeVisible();
  expect((await runAxeScan(page)).violations).toEqual([]);
  await assertNoHorizontalOverflow(page);
  await page.getByRole('link',{name:'Write a client handoff',exact:true}).click();
  const file = page.getByRole('link',{name:/Download practice file/});
  const response = await request.get(await file.getAttribute('href'));
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain('24 blue tote bags');
});
