import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createStaticServer } from '../tests/e2e/helpers/static-server.mjs';

const outputDir = path.resolve(process.argv[2] || 'docs/freebies/evidence');
const server = createStaticServer();
await fs.mkdir(outputDir, { recursive: true });
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch();
  const desktop = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  const captures = [
    [desktop, '/freebies/', 'river-desktop'],
    [mobile, '/freebies/', 'river-mobile'],
    [mobile, '/freebies/catalog/?q=unlikely-matching-goal-028', 'catalog-empty-mobile'],
    [desktop, '/freebies/catalog/?q=video', 'catalog-video-desktop'],
    [desktop, '/freebies/r/comfyui/', 'detail-desktop'],
    [mobile, '/freebies/kits/filipino-starter-path/', 'kit-mobile'],
    [desktop, '/freebies/learn/', 'learn-desktop'],
    [mobile, '/freebies/lab/', 'lab-mobile'],
    [desktop, '/work/ai-freebies-river/', 'case-study-desktop'],
    [mobile, '/work/ai-freebies-river/', 'case-study-mobile']
  ];
  for (const [page, route, name] of captures) {
    const response = await page.goto(base + route, { waitUntil: 'networkidle' });
    if (!response?.ok()) throw new Error(`Failed to render ${route}`);
    await capture(page, name);
  }
  await mobile.goto(base + '/freebies/', { waitUntil: 'networkidle' });
  const menu = mobile.locator('header details summary');
  await menu.focus();
  await menu.press('Enter');
  await mobile.getByRole('navigation', { name: 'Mobile River navigation' }).waitFor();
  await capture(mobile, 'mobile-menu-focus');
  await mobile.keyboard.press('Escape');
  if (!(await menu.evaluate((element) => document.activeElement === element && !element.parentElement.open))) {
    throw new Error('Escape must close the menu and return focus');
  }
  await mobile.route('**/freebies/data/version.json', async (route) => {
    const original = await route.fetch();
    await route.fulfill({ json: { ...await original.json(), pipeline_status: 'stale' } });
  });
  await mobile.goto(base + '/freebies/catalog/', { waitUntil: 'networkidle' });
  await mobile.getByText('Catalog snapshot is stale.', { exact: false }).scrollIntoViewIfNeeded();
  await capture(mobile, 'catalog-stale-mobile');

  await mobile.unroute('**/freebies/data/version.json');
  await mobile.route('**/freebies/data/version.json', (route) => route.fulfill({ status: 503, body: 'Unavailable' }));
  await mobile.goto(base + '/freebies/catalog/', { waitUntil: 'networkidle' });
  await mobile.getByRole('button', { name: 'Retry update check' }).scrollIntoViewIfNeeded();
  await capture(mobile, 'catalog-error-mobile');

  await mobile.unroute('**/freebies/data/version.json');
  await mobile.route('**/freebies/data/version.json', async (route) => {
    const original = await route.fetch();
    const metadata = await original.json();
    await route.fulfill({ json: { ...metadata, catalog_version: metadata.catalog_version + 1 } });
  });
  await mobile.goto(base + '/freebies/catalog/?q=video', { waitUntil: 'networkidle' });
  await mobile.getByRole('button', { name: /new discoveries available/i }).waitFor();
  await capture(mobile, 'catalog-update-mobile');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}

async function capture(page, name) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled([...document.images].filter((image) => image.complete).map((image) => image.decode()));
  });
  const screenshot = await page.screenshot({ animations: 'disabled' });
  await sharp(screenshot).webp({ quality: 82 }).toFile(path.join(outputDir, `${name}.webp`));
  console.log(name);
}
