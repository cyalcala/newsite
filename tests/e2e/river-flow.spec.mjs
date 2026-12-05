import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const flow = '/freebies/flow/';
const secret = 'PrivateFixtureRiver';
async function images() {
  const red = await sharp({ create: { width: 1800, height: 900, channels: 3, background: '#c83218' } })
    .withExif({ IFD0: { Artist: secret } }).jpeg().toBuffer();
  const blue = await sharp({ create: { width: 100, height: 200, channels: 4, background: '#2346d2' } })
    .png().toBuffer();
  expect(red.includes(Buffer.from(secret))).toBe(true);
  return [
    { name: secret + '.jpg', mimeType: 'image/jpeg', buffer: red },
    { name: 'second.png', mimeType: 'image/png', buffer: blue },
  ];
}

// Locate the encoded image streams using their declared sizes, then decode them
// with libvips. This consumer never imports River's encoder or PDF verifier.
async function verifyImages(pdf) {
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  const bytes = pdf.toString('latin1');
  expect(bytes).not.toContain(secret);
  expect(bytes).not.toContain('Exif\x00\x00');
  expect(bytes.match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  const photos = [];
  const headers = /\d+\s+\d+\s+obj\s*<<(.*?)>>\s*stream\r?\n/gs;
  for (const match of bytes.matchAll(headers)) {
    const dict = match[1].split('endobj').pop();
    if (!/\/Subtype\s*\/Image\b/.test(dict)) continue;
    const size = Number(/\/Length\s+(\d+)/.exec(dict)?.[1]);
    expect(size).toBeGreaterThan(0);
    const start = match.index + match[0].length;
    const jpeg = pdf.subarray(start, start + size);
    expect(jpeg.subarray(0, 2).toString('hex')).toBe('ffd8');
    const decoded = sharp(jpeg);
    const { width, height, exif } = await decoded.metadata();
    expect(exif).toBeUndefined();
    const { data } = await decoded.resize(1, 1).raw().toBuffer({ resolveWithObject: true });
    photos.push({ width, height, pixel: [...data] });
  }
  expect(photos.map(({ width, height }) => [width, height])).toEqual([[1600, 800], [100, 200]]);
  expect(photos[0].pixel[0]).toBeGreaterThan(photos[0].pixel[2] + 100);
  expect(photos[1].pixel[2]).toBeGreaterThan(photos[1].pixel[0] + 100);
}

test('prepare two submission photos privately, inspect preview and verify the downloaded PDF', async ({ page, context }, testInfo) => {
  const requests = [];
  await context.route(/^https?:/, async (route) => {
    const request = route.request();
    requests.push({ url: request.url(), method: request.method(), body: request.postData() });
    await route.continue();
  });
  await page.goto(flow);
  await page.locator('input[type=file]').setInputFiles(await images());
  const download = page.getByRole('link', { name: /download PDF/i });
  await expect(download).toBeVisible();
  await expect(page.locator('#flow-preview')).toBeVisible();
  const previews = page.locator('#flow-preview img');
  await expect(previews).toHaveCount(2);
  await expect.poll(() => previews.first().evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
  const waiting = page.waitForEvent('download');
  await download.click();
  const result = await waiting;
  expect(result.suggestedFilename()).toMatch(/\.pdf$/i);
  const pdf = await readFile(await result.path());
  await verifyImages(pdf);
  await testInfo.attach('synthetic-two-page-submission.pdf', { body: pdf, contentType: 'application/pdf' });
  expect(requests.every(({ url, method, body }) =>
    new URL(url).origin === new URL(page.url()).origin && method === 'GET' && !body && !url.includes(secret))).toBe(true);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(secret);
});

test('reject malformed input and recover with another selection', async ({ page }) => {
  await page.goto(flow);
  const picker = page.locator('input[type=file]');
  await picker.setInputFiles({ name: 'damaged.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('broken') });
  await expect(page.locator('#flow-status')).toContainText(/file|image|JPEG|PNG|recogniz|damage|format/i);
  await expect(page.getByRole('link', { name: /download PDF/i })).toBeHidden();
  await picker.setInputFiles([(await images())[1]]);
  await expect(page.getByRole('link', { name: /download PDF/i })).toBeVisible();
});

test('search is keyboard accessible, retains shared state and fits a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(flow);
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const search = page.locator('#flow-search');
  await search.fill('nonexistent-fixture-72');
  await search.press('Enter');
  await expect(page).toHaveURL(/q=nonexistent-fixture-72/);
  await page.reload();
  await expect(search).toHaveValue('nonexistent-fixture-72');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(result.violations).toEqual([]);
});

test('recover when a batch exceeds the file budget', async ({ page }) => {
  await page.goto(flow);
  const picker = page.locator('input[type=file]');
  const photo = (await images())[1];
  await picker.setInputFiles(Array.from({ length: 9 }, (_, index) => ({ ...photo, name: index + '.png' })));
  await expect(page.locator('#flow-status')).toContainText(/8|eight/i);
  await expect(page.getByRole('link', { name: /download PDF/i })).toBeHidden();
  await picker.setInputFiles([photo]);
  await expect(page.getByRole('link', { name: /download PDF/i })).toBeVisible();
});

test('an explicitly saved workspace can reopen offline and finish a new PDF', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright offline service worker lifecycle is exercised in Chromium.');
  await page.goto(flow);
  await page.getByRole('button', { name: /keep this workflow offline/i }).click();
  await expect(page.locator('#flow-offline-status')).toContainText(/ready offline/i);
  await context.setOffline(true);
  await page.reload();
  await page.locator('input[type=file]').setInputFiles(await images());
  const waiting = page.waitForEvent('download');
  await page.getByRole('link', { name: /download PDF/i }).click();
  await verifyImages(await readFile(await (await waiting).path()));
});

test('cancel a pending operation and discard its output before starting over', async ({ page }) => {
  await page.goto(flow);
  const url = '**/flow/engine/client.mjs';
  let release;
  const hold = new Promise((done) => { release = done; });
  await page.route(url, async (route) => { await hold; await route.continue(); }, { times: 1 });
  const photo = (await images())[1];
  const picker = page.locator('input[type=file]');
  try {
    await picker.setInputFiles([photo]);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.locator('#flow-status')).toContainText(/cancel/i);
    await expect(picker).toBeFocused();
  } finally { release(); }
  await picker.setInputFiles([photo]);
  await expect(page.getByRole('link', { name: /download PDF/i })).toBeVisible();
  await page.getByRole('button', { name: /clear photos/i }).click();
  await expect(page.locator('#flow-preview img')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /download PDF/i })).toBeHidden();
});

test('retrieve a favorite from the unified directory on a later visit', async ({ page }) => {
  await page.goto(flow + '?kind=template#flow-directory');
  const button = page.locator('#flow-results').getByRole('button', { name: /favorite client handoff/i });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#flow-favorites').selectOption('favorite');
  await page.reload();
  await expect(page.locator('#flow-results li')).toHaveCount(1);
  await expect(page.locator('#flow-results').getByRole('link')).toHaveAttribute('href', /client-handoff\.md$/);
});
